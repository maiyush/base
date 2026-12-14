import { PlusIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { buttonVariants } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

/**
 * The section header "+". With `category`, the form is born with the
 * section category filled (`initialCategory`).
 */
export function DocumentAddRowLink({
  slug,
  category,
}: {
  readonly slug: string
  readonly category?: string
}): React.JSX.Element {
  return (
    <Link
      to="/tables/$slug/row/new"
      params={{ slug }}
      search={{ category }}
      className={cn(
        buttonVariants({
          variant: 'ghost',
          size: 'icon-sm',
          className: 'cursor-pointer opacity-40 hover:opacity-100',
        }),
      )}
      data-slot="button"
      aria-label={m.views_document_heading_row_add_record_section()}
    >
      <PlusIcon />
    </Link>
  )
}

/** The title size per level; `h1` belongs to the page, not the section. */
const HEADING_STYLES: Record<number, string | undefined> = {
  2: 'text-2xl font-bold mt-8 border-b pb-2',
  3: 'text-xl font-semibold mt-6',
  4: 'text-lg font-semibold mt-4',
  5: 'text-base font-semibold mt-3',
  6: 'text-sm font-semibold mt-2',
}

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const

export function DocumentHeadingRow({
  id,
  level,
  className,
  children,
  icon,
  actions,
}: {
  readonly id: string
  readonly level: number
  readonly className?: string
  readonly children: React.ReactNode
  readonly icon?: React.ReactNode
  readonly actions?: React.ReactNode
}): React.JSX.Element {
  const Tag: React.ElementType = HEADING_TAGS[level - 1] ?? 'h2'

  return (
    <div data-slot="document-heading-row">
      <Tag
        id={id}
        className={cn(className, HEADING_STYLES[level])}
      >
        <span className="inline-flex items-center gap-1 w-full">
          {icon && <span className="inline-flex opacity-70">{icon}</span>}
          <span>{children}</span>
          {actions && (
            <span className="inline-flex no-print mt-auto">{actions}</span>
          )}
        </span>
      </Tag>
    </div>
  )
}
