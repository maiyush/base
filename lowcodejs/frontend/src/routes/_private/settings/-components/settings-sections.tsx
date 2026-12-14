import React from 'react'

import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

/**
 * The five sections of the settings screen. Read and edit modes mount the
 * same cards in the same groups, so the side navigation is a single one.
 */
export const SETTINGS_SECTIONS = [
  {
    id: 'settings-geral',
    get title(): string {
      return m.settings_section_general()
    },
  },
  {
    id: 'settings-aparencia',
    get title(): string {
      return m.settings_section_appearance()
    },
  },
  {
    id: 'settings-armazenamento',
    get title(): string {
      return m.settings_section_storage()
    },
  },
  {
    id: 'settings-integracoes',
    get title(): string {
      return m.settings_section_integrations()
    },
  },
  {
    id: 'settings-seguranca',
    get title(): string {
      return m.settings_section_security()
    },
  },
] as const

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id']

/**
 * Sections navigation on the left (lg+) and a shortcuts strip on top (below
 * lg). Anchors, not Tabs: in edit mode a validation error in a hidden
 * group would be invisible; here every card stays mounted and the link
 * only scrolls to the section.
 */
export function SettingsSectionsLayout({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <nav
        aria-label={m.settings_sections_settings_sections()}
        className="bg-background/95 sticky top-0 z-sticky -mx-1 overflow-x-auto px-1 py-1 lg:w-48 lg:shrink-0 lg:py-0"
      >
        <ul className="flex gap-1 lg:flex-col">
          {SETTINGS_SECTIONS.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 block rounded-md px-3 py-1.5 text-sm whitespace-nowrap outline-none focus-visible:ring-3"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1 flex flex-col gap-8">{children}</div>
    </div>
  )
}

export function SettingsSection({
  id,
  children,
  className,
}: {
  readonly id: SettingsSectionId
  readonly children: React.ReactNode
  readonly className?: string
}): React.JSX.Element {
  const section = SETTINGS_SECTIONS.find((item) => item.id === id)
  const headingId = `${id}-titulo`

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn('scroll-mt-14 flex flex-col gap-4', className)}
    >
      <h2
        id={headingId}
        className="text-base font-semibold"
      >
        {section?.title}
      </h2>
      {children}
    </section>
  )
}
