import {
  DatabaseIcon,
  FlowArrowIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react'
import { getRouteApi } from '@tanstack/react-router'
import type * as React from 'react'

import { Logo } from '#/components/common/layout'
import { Picture } from '#/components/common/picture'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

const rootApi = getRouteApi('__root__')

type BrandPanelProps = {
  readonly className?: string
}

type Feature = {
  readonly icon: React.ReactNode
  readonly title: string
  readonly description: string
}

const FEATURES: ReadonlyArray<Feature> = [
  {
    icon: <DatabaseIcon className="size-4" />,
    get title(): string {
      return m.auth_brand_feature_tables_title()
    },
    get description(): string {
      return m.auth_brand_feature_tables_description()
    },
  },
  {
    icon: <SquaresFourIcon className="size-4" />,
    get title(): string {
      return m.auth_brand_feature_forms_title()
    },
    get description(): string {
      return m.auth_brand_feature_forms_description()
    },
  },
  {
    icon: <FlowArrowIcon className="size-4" />,
    get title(): string {
      return m.auth_brand_feature_automations_title()
    },
    get description(): string {
      return m.auth_brand_feature_automations_description()
    },
  },
]

export function BrandPanel({ className }: BrandPanelProps): React.JSX.Element {
  const { baseUrl, loginBackgroundUrl } = rootApi.useLoaderData()

  // When MASTER configures a background image, it replaces the whole
  // panel. `object-cover` ensures any proportion/size fills the
  // space without distorting or breaking the layout.
  if (loginBackgroundUrl) {
    let src = `${baseUrl}${loginBackgroundUrl}`
    if (/^https?:\/\//.test(loginBackgroundUrl)) src = loginBackgroundUrl

    return (
      <aside
        data-slot="brand-panel"
        className={cn('relative isolate overflow-hidden', className)}
      >
        <Picture
          src={src}
          width={1600}
          height={1200}
          position="lcp"
          alt=""
          aria-hidden
          className="absolute inset-0 size-full object-cover"
        />
      </aside>
    )
  }

  // The brand on its own gradient: logo, the promise and what the product does.
  // No decoration standing in for content (no blurred orbs, no fake app window,
  // no glass chips): `frontend.md` §10.8, the impeccable craft floor.
  return (
    <aside
      data-slot="brand-panel"
      className={cn(
        'bg-brand-gradient relative isolate flex-col justify-between overflow-hidden p-10 xl:p-14',
        className,
      )}
    >
      <span className="inline-flex self-start rounded-xl bg-white/95 px-3.5 py-2.5 dark:bg-white/10 dark:ring-1 dark:ring-white/15">
        <Logo className="block h-7 w-auto" />
      </span>

      <div className="animate-rise-in max-w-md">
        <h2 className="heading-section text-white">
          {m.auth_brand_panel_build_applications_without_writing_all()}{' '}
          <span className="text-brand-orange">{m.auth_brand_panel_code()}</span>
        </h2>
        <p className="mt-4 max-w-md text-lg leading-relaxed font-medium text-white/90">
          {m.auth_brand_panel_tables_forms_dashboards_automations_single()}
        </p>

        <ul className="mt-10 flex flex-col gap-5">
          {FEATURES.map((feature) => (
            <li
              key={feature.title}
              className="flex items-start gap-3"
            >
              <span className="text-brand-orange mt-0.5 flex shrink-0">
                {feature.icon}
              </span>
              <div>
                <p className="text-sm font-medium text-white">
                  {feature.title}
                </p>
                <p className="text-body-sm leading-relaxed text-white/80">
                  {feature.description}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <a
        href="https://lowcodejs.org"
        target="_blank"
        rel="noopener noreferrer"
        className="self-start text-sm text-white/80 underline-offset-4 hover:text-white hover:underline"
      >
        lowcodejs.org
      </a>
    </aside>
  )
}
