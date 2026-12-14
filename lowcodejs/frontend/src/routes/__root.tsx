import { IconContext } from '@phosphor-icons/react'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import type * as React from 'react'

import { NotFoundPage } from '#/components/common/not-found-page'
import { RouteError, RoutePending } from '#/components/common/route-status'
import { Toaster } from '#/components/ui/sonner'
import { TooltipProvider } from '#/components/ui/tooltip'
import { Env } from '#/env'
import { useTheme } from '#/hooks/use-theme'
import { request } from '#/integrations/tanstack-query/http'
import type { PublicSettingResponse } from '#/integrations/tanstack-query/queries/setting'
import { getAppBaseUrl } from '#/lib/get-api-config'
import { ICON_DEFAULTS } from '#/lib/icon-defaults'
import {
  canonicalUrl,
  isNotFoundHead,
  localizedHeadLinks,
  openGraphLocale,
  preconnectLinks,
  robotsMeta,
} from '#/lib/page-head'
import {
  templateOverrideCss,
  templateStylesheetHref,
} from '#/lib/template-style'
import { WORKSPACE_HEADER } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type { RouterContext } from '#/router'
import appCss from '#/styles.css?url'
import { TEMPLATE_DEFAULT_ID } from '@lowcodejs/shared'

import { PendingToast } from './-components/pending-toast'

const FALLBACK_SETTINGS = {
  systemName: 'LowCodeJs',
  get systemDescription(): string {
    return m.layout_page_head_default_description()
  },
  aiAssistantEnabled: false,
  chatHistoryEnabled: false,
  setupCompleted: false,
  setupCurrentStep: 'admin',
  logoSmallDarkUrl: null,
  logoLargeDarkUrl: null,
  loginBackgroundUrl: null,
  template: TEMPLATE_DEFAULT_ID,
  templateVersion: '0',
  templatePrimaryColor: null,
  templateRadius: null,
  templateFontSans: null,
} as const

/**
 * The value the workspace saved, or nothing. A new workspace document
 * is born with the schema defaults ("LowCodeJs"), not with the installation
 * brand: equal to the default counts as "did not customize".
 */
function personalized(
  value: string | undefined,
  schemaDefault: string,
): string | undefined {
  if (!value || value === schemaDefault) return undefined
  return value
}

/**
 * The active workspace plan is optional: without it, the installation one applies. Its
 * failure becomes `null` here, and does not bring down the installation `Promise.all`.
 */
async function readActivePlane(): Promise<PublicSettingResponse | null> {
  try {
    return await request<PublicSettingResponse>('/setting/public')
  } catch {
    return null
  }
}

/**
 * Through `request()`, not a raw `fetch`: it is the only way for the call to
 * inherit the right address on each side (`SERVER_API_URL` on SSR) and the
 * normalized error. The route is public, so the refresh never fires — but an API that is down
 * here must not bring down the document, hence the catch with a fallback.
 *
 * The **only** call that does not use the `queries/` factory, for a structural
 * reason: a server function has no `QueryClient`. The response shape comes
 * from the contract all the same (`PublicSettingResponse`).
 */
const getSystemSettings = createServerFn({ method: 'GET' }).handler(
  async () => {
    try {
      // Two plans. The installation one answers for the setup and for the brand of whoever
      // did not customize (without it, another workspace saw "LowCodeJs" in the title).
      // The active workspace one (`X-Workspace` inherited from the cookie) answers for AI
      // and for the brand it saved: it is the document `PUT /setting` edits and
      // the backend reads for the chat. Reading only the installation made the name saved
      // in Configuracoes and the Assistant enabled in the workspace never show up.
      const [installation, active] = await Promise.all([
        request<PublicSettingResponse>('/setting/public', {
          headers: { [WORKSPACE_HEADER]: '' },
        }),
        readActivePlane(),
      ])
      const plane = active ?? installation
      return {
        systemName:
          personalized(plane.SYSTEM_NAME, FALLBACK_SETTINGS.systemName) ||
          installation.SYSTEM_NAME ||
          FALLBACK_SETTINGS.systemName,
        systemDescription:
          personalized(
            plane.SYSTEM_DESCRIPTION,
            FALLBACK_SETTINGS.systemDescription,
          ) ||
          installation.SYSTEM_DESCRIPTION ||
          FALLBACK_SETTINGS.systemDescription,
        aiAssistantEnabled: plane.AI_ASSISTANT_ENABLED ?? false,
        chatHistoryEnabled: plane.CHAT_HISTORY_ENABLED ?? false,
        setupCompleted: installation.SETUP_COMPLETED ?? false,
        setupCurrentStep: installation.SETUP_CURRENT_STEP ?? 'admin',
        logoSmallDarkUrl:
          plane.LOGO_SMALL_DARK_URL ?? installation.LOGO_SMALL_DARK_URL ?? null,
        logoLargeDarkUrl:
          plane.LOGO_LARGE_DARK_URL ?? installation.LOGO_LARGE_DARK_URL ?? null,
        loginBackgroundUrl:
          plane.LOGIN_BACKGROUND_URL ??
          installation.LOGIN_BACKGROUND_URL ??
          null,
        // The theme is the installation's, never the workspace's: the login has no workspace.
        template: installation.TEMPLATE ?? TEMPLATE_DEFAULT_ID,
        templateVersion: installation.TEMPLATE_VERSION ?? '0',
        templatePrimaryColor: installation.TEMPLATE_PRIMARY_COLOR ?? null,
        templateRadius: installation.TEMPLATE_RADIUS ?? null,
        templateFontSans: installation.TEMPLATE_FONT_SANS ?? null,
      }
    } catch {
      return FALLBACK_SETTINGS
    }
  },
)

export const Route = createRootRouteWithContext<RouterContext>()({
  // The loader uses raw serverFns (bootstrap+meta baseUrl/appUrl/settings),
  // which do not go through the React Query cache. Without staleTime, the `intent` preload
  // re-fires the serverFn trio on every sidebar hover. This data is
  // static for the session, so it never needs re-preloading.
  preloadStaleTime: Infinity,
  staleTime: Infinity,
  loader: async () => {
    // The PUBLIC API address, for og:image and favicon — never the
    // transport `baseUrl()`, which on SSR returns the internal Docker address
    // no crawler reaches.
    const baseUrl = Env.API_URL
    const [appUrl, settings] = await Promise.all([
      getAppBaseUrl(),
      getSystemSettings(),
    ])
    return {
      baseUrl,
      appUrl,
      systemName: settings.systemName,
      systemDescription: settings.systemDescription,
      aiAssistantEnabled: settings.aiAssistantEnabled,
      chatHistoryEnabled: settings.chatHistoryEnabled,
      logoSmallDarkUrl: settings.logoSmallDarkUrl,
      logoLargeDarkUrl: settings.logoLargeDarkUrl,
      loginBackgroundUrl: settings.loginBackgroundUrl,
      template: settings.template,
      templateVersion: settings.templateVersion,
      templatePrimaryColor: settings.templatePrimaryColor,
      templateRadius: settings.templateRadius,
      templateFontSans: settings.templateFontSans,
    }
  },
  component: RootDocument,
  pendingComponent: RoutePending,
  errorComponent: RouteError,
  notFoundComponent: NotFoundPage,
  head: ({ loaderData, matches }) => {
    const systemName = loaderData?.systemName || FALLBACK_SETTINGS.systemName
    let pageTitle = systemName
    const notFound = isNotFoundHead(matches)
    if (notFound) {
      pageTitle = `${m.common_not_found_title()} - ${systemName}`
    }
    const systemDescription =
      loaderData?.systemDescription || FALLBACK_SETTINGS.systemDescription
    const appUrl = loaderData?.appUrl || ''
    const baseUrl = loaderData?.baseUrl || ''
    const ogImage = `${baseUrl}/storage/logo-small.webp`

    // One canonical per page, from the leaf match (path plus the parameters
    // that name the page), with its `hreflang` siblings, and none on "not
    // found": a 404 has no canonical.
    let canonical = canonicalUrl(appUrl, matches.at(-1))
    if (notFound) canonical = undefined

    // Fine adjustment of the MASTER (color, radius, font) over the template.
    const templateStyles: Array<{ children: string }> = []
    const overrides = templateOverrideCss({
      primaryColor: loaderData?.templatePrimaryColor ?? null,
      radius: loaderData?.templateRadius ?? null,
      fontSans: loaderData?.templateFontSans ?? null,
    })
    if (overrides) templateStyles.push({ children: overrides })

    return {
      meta: [
        { charSet: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title: pageTitle },
        { name: 'description', content: systemDescription },
        { property: 'og:title', content: systemName },
        { property: 'og:description', content: systemDescription },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: appUrl },
        { property: 'og:image', content: ogImage },
        { property: 'og:image:width', content: '200' },
        { property: 'og:image:height', content: '200' },
        { property: 'og:site_name', content: systemName },
        { property: 'og:locale', content: openGraphLocale() },
        { name: 'twitter:card', content: 'summary' },
        { name: 'twitter:title', content: systemName },
        { name: 'twitter:description', content: systemDescription },
        { name: 'twitter:image', content: ogImage },
        ...robotsMeta(
          matches.map((match): string => match.routeId),
          notFound,
          import.meta.env.PROD,
        ),
      ],
      links: [
        ...preconnectLinks(baseUrl, appUrl),
        { rel: 'stylesheet', href: appCss },
        // After `appCss`: the template `theme.css` only overrides tokens that
        // `styles.css` already defines, and the order breaks the tie.
        {
          rel: 'stylesheet',
          href: templateStylesheetHref(
            baseUrl,
            loaderData?.template ?? TEMPLATE_DEFAULT_ID,
            loaderData?.templateVersion ?? '0',
          ),
        },
        {
          rel: 'icon',
          type: 'image/webp',
          href: ogImage,
        },
        ...localizedHeadLinks(canonical),
      ],
      styles: templateStyles,
      scripts: [
        {
          type: 'application/ld+json',
          // `name`/`description` are editable by whoever has MANAGE_SETTINGS, and
          // `JSON.stringify` does not escape `<`: a `</script>` in the description would close
          // the tag and inject HTML into every visitor's page. `<` is the
          // valid JSON escape, so the content stays the same.
          children: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: systemName,
            description: systemDescription,
            url: appUrl,
            image: ogImage,
          }).replace(/</g, '\\u003c'),
        },
      ],
    }
  },
})

function RootDocument(): React.JSX.Element {
  // The chosen theme comes from the cookie on both sides, so the server already
  // renders the right class; without one (`null`) the CSS follows the system
  // (DECISIONS #46, `integrations/theme/get-theme.ts`).
  const { theme } = useTheme()
  const { template } = Route.useLoaderData()

  return (
    // `lang` is the current locale: screen readers pick the voice and the
    // browser hyphenates by it (_doc-lib/paraglide.md#/tanstack-start,
    // https://paraglidejs.com/tanstack-start).
    <html
      lang={getLocale()}
      data-template={template}
      className={theme ?? undefined}
    >
      <head>
        <HeadContent />
      </head>
      <body className="antialiased">
        <IconContext.Provider value={ICON_DEFAULTS}>
          <TooltipProvider>
            <div className="isolate">
              <Outlet />
            </div>
            <Toaster />
            <PendingToast />
          </TooltipProvider>
        </IconContext.Provider>
        <Scripts />
      </body>
    </html>
  )
}
