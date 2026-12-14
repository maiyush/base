import { queryOptions } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { setupSecretHeader } from '#/lib/setup-secret'
import { WORKSPACE_HEADER } from '#/lib/workspace-cookie'
import type {
  AdministratorSettingShowResponse,
  SetupStepStatusResponse,
  TemplateSummary,
} from '@lowcodejs/shared'

import { request } from '../http'
import type { ReadOptions } from './_shared'

/** Default `perPage` of the lists; mirrors the `validateSearch` default. */
const DEFAULT_PER_PAGE = 50

/**
 * The Setting `perPage` when it differs from the default, or `undefined` when there
 * is nothing to override.
 *
 * The check is `Number.isInteger(...) && > 0` on purpose, and not a loose
 * `!== DEFAULT_PER_PAGE`. `PAGINATION_PER_PAGE` may be missing from the
 * Setting document, and `undefined !== 50` is **true**: the routes
 * redirected with `perPage: undefined`, which the router omits from the URL. The
 * `beforeLoad` re-entered, again did not see `perPage` in the query string, and
 * redirected once more: 307 to the same route, forever. That was the
 * ERR_TOO_MANY_REDIRECTS of the paginated lists.
 *
 * A useless value (missing, non-number, zero, negative, NaN) returns `undefined`:
 * the route loads with its own default instead of spinning.
 */
export function resolvePerPageOverride(
  queryClient: QueryClient,
): number | undefined {
  const perPage = queryClient.getQueryData<AdministratorSettingShowResponse>(
    queryKeys.settings.all,
  )?.PAGINATION_PER_PAGE

  if (!Number.isInteger(perPage) || Number(perPage) <= 0) return undefined
  if (perPage === DEFAULT_PER_PAGE) return undefined

  return perPage
}

// ---------------------------------------------------------------------------
// /setting
// ---------------------------------------------------------------------------

/** `GET /templates`: the catalog read from the templates folder (MANAGE_SETTINGS). */
export const templatesQueryOptions = (): ReadOptions<
  Array<TemplateSummary>,
  readonly ['templates']
> =>
  queryOptions({
    queryKey: queryKeys.templates.all,
    queryFn: async ({ signal }) =>
      request<Array<TemplateSummary>>('/templates', { signal }),
  })

export const settingQueryOptions = (): ReadOptions<
  AdministratorSettingShowResponse,
  readonly ['settings']
> =>
  queryOptions({
    queryKey: queryKeys.settings.all,
    queryFn: async ({ signal }) => {
      return request<AdministratorSettingShowResponse>('/setting', { signal })
    },
    refetchOnMount: (query) => query.state.isInvalidated,
  })

// ---------------------------------------------------------------------------
// /setup
// ---------------------------------------------------------------------------

export const setupStatusQueryOptions = (): ReadOptions<
  SetupStepStatusResponse,
  ReturnType<typeof queryKeys.setup.status>
> =>
  queryOptions({
    queryKey: queryKeys.setup.status(),
    queryFn: async ({ signal }) => {
      // The secret goes along: without it the server answers whether setup finished,
      // but not which step is current (T32). Without the step, the layout falls into
      // `?? 'admin'` and the wizard goes back to the first screen on every reload.
      // On the installation plane, with an empty `X-Workspace`: setup belongs to the
      // installation, and with the cookie of a workspace without membership (forged, or
      // of someone who left it) the API refused the status with 403
      // `NOT_A_WORKSPACE_MEMBER`. `_private` reads the status before the block that
      // handles a refused workspace, and SSR responded 500 "Algo deu errado"
      // (FE-038, WS-06).
      return request<SetupStepStatusResponse>('/setup/status', {
        signal,
        headers: { ...setupSecretHeader(), [WORKSPACE_HEADER]: '' },
      })
    },
    // Zero on purpose: live status, which the 60s default would freeze. Not even
    // "completed" stays fresh forever: SSR dehydrates the real status and client
    // navigation must be able to ask for it again (SETUP-03c).
    staleTime: 0,
    // Without an observer (only `beforeLoad` reads it), the cache was garbage collected
    // in 5 min and the next navigation waited for `/setup/status` again.
    gcTime: Infinity,
  })

// ---------------------------------------------------------------------------
// /setting/public
// ---------------------------------------------------------------------------

/** The only route the document fetches before there is a session. */
export const publicSettingQueryOptions = (): ReadOptions<
  PublicSettingResponse,
  readonly ['setting', 'public']
> =>
  queryOptions({
    queryKey: queryKeys.publicSetting.all,
    queryFn: async ({ signal }) =>
      request<PublicSettingResponse>('/setting/public', { signal }),
  })

export type PublicSettingResponse = {
  SYSTEM_NAME?: string
  SYSTEM_DESCRIPTION?: string
  AI_ASSISTANT_ENABLED?: boolean
  CHAT_HISTORY_ENABLED?: boolean
  SETUP_COMPLETED?: boolean
  SETUP_CURRENT_STEP?: string
  LOGO_SMALL_DARK_URL?: string | null
  LOGO_LARGE_DARK_URL?: string | null
  LOGIN_BACKGROUND_URL?: string | null
  TEMPLATE?: string
  TEMPLATE_VERSION?: string
  TEMPLATE_PRIMARY_COLOR?: string | null
  TEMPLATE_RADIUS?: string | null
  TEMPLATE_FONT_SANS?: string | null
}
