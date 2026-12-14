import { DotsThreeIcon } from '@phosphor-icons/react'
import React from 'react'

import { PageShellHeader } from '#/components/common/page-shell'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { FilterTrigger } from './filters'
import { useListShellContext, useTrashedView } from './list-shell-context'

export type ListShellHeaderProps = React.ComponentProps<typeof PageShellHeader>

/** The list header: identification on the left, actions on the right. */
export function ListShellHeader({
  children,
  ...props
}: ListShellHeaderProps): React.JSX.Element {
  return (
    <PageShellHeader
      data-slot="list-shell-header"
      {...props}
    >
      {children}
    </PageShellHeader>
  )
}

export type ListShellTitleProps = Merge<
  React.ComponentProps<'div'>,
  { readonly children: React.ReactNode }
>

/** The identification block: title and, when present, the supporting line. */
export function ListShellTitle({
  children,
  className,
  ...props
}: ListShellTitleProps): React.JSX.Element {
  return (
    <div
      data-slot="list-shell-title"
      className={cn('flex flex-col gap-1', className)}
      {...props}
    >
      {children}
    </div>
  )
}

export function ListShellHeading({
  children,
  className,
  ...props
}: React.ComponentProps<'h1'>): React.JSX.Element {
  const trashed = useTrashedView()
  return (
    <h1
      data-slot="list-shell-heading"
      className={cn('text-2xl font-medium', className)}
      {...props}
    >
      {children}
      {trashed && (
        <span className="text-muted-foreground font-normal">
          {' '}
          {m.kit_list_shell_header_trash()}
        </span>
      )}
    </h1>
  )
}

export function ListShellDescription({
  children,
  className,
  ...props
}: React.ComponentProps<'p'>): React.JSX.Element {
  return (
    <p
      data-slot="list-shell-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    >
      {children}
    </p>
  )
}

export type ListShellActionsProps = Merge<
  React.ComponentProps<'div'>,
  {
    /**
     * The secondary actions. On `sm`+ they stay on the row, before the `children`;
     * below `sm` they leave the row and open through the "Mais" button, on their
     * own row under the bar. The `children` (Filters and the primary action) are
     * always visible.
     */
    readonly more?: React.ReactNode
  }
>

/**
 * The right-side actions. The first child is the grid portal node, published in
 * context; that is how the row-selection buttons show up here.
 *
 * With `more`, the portal node (the column picker) goes along with the
 * secondary ones: at 375px the table grid bar wrapped into three lines.
 *
 * "Mais" is a disclosure (the actions drop to their own row) and not a
 * `DropdownMenu`: among the secondary actions there are menus, dialogs opened by
 * `ref` and the wizard Sheet, which do not survive inside a menu popup (the
 * popup closes and unmounts the trigger before the dialog opens).
 */
export function ListShellActions({
  children,
  more,
  className,
  ...props
}: ListShellActionsProps): React.JSX.Element {
  const { setToolbarNode } = useListShellContext('ListShellActions')
  const [moreOpen, setMoreOpen] = React.useState(false)
  const moreId = React.useId()

  /*
    `contents` so the portal node does not create a box: empty it would add a
    phantom `gap` to the left of the actions, and filled it would nest the button
    in an unstyled div instead of letting it be a direct item of this flex.
  */
  const toolbar = (
    <div
      ref={setToolbarNode}
      className="contents"
    />
  )

  return (
    <div
      data-slot="list-shell-actions"
      className={cn('flex flex-wrap items-center justify-end gap-2', className)}
      {...props}
    >
      {!more && toolbar}
      {more && (
        <React.Fragment>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shadow-none sm:hidden"
            aria-expanded={moreOpen}
            aria-controls={moreId}
            data-testid="list-shell-more-btn"
            onClick={() => setMoreOpen((open) => !open)}
          >
            <DotsThreeIcon data-icon="inline-start" />
            <span>{m.kit_list_shell_header_more()}</span>
          </Button>
          {/* `contents` on `sm`+: the secondary actions stay direct items of the
              bar. Below it, `order-last` + `w-full` move the open group to its
              own row, after the primary action. Hidden and not unmounted: the
              CSV import dialog is opened by `ref`. */}
          <div
            id={moreId}
            data-slot="list-shell-more"
            data-open={moreOpen || undefined}
            className="contents max-sm:hidden max-sm:data-open:order-last max-sm:data-open:flex max-sm:data-open:w-full max-sm:data-open:flex-wrap max-sm:data-open:items-center max-sm:data-open:justify-end max-sm:data-open:gap-2"
          >
            {toolbar}
            {more}
          </div>
        </React.Fragment>
      )}
      {children}
    </div>
  )
}

export type ListShellFilterTriggerProps = Omit<
  React.ComponentProps<typeof FilterTrigger>,
  'activeFiltersCount' | 'fields' | 'isOpen' | 'onClick' | 'table' | 'folders'
>

/**
 * The filter bar trigger, already wired to the context.
 *
 * It disappears when there is no filterable field, the same guard that
 * `ListShellBody` applies to the bar, so both halves of the filter UI appear
 * and disappear together without each screen repeating the condition.
 */
export function ListShellFilterTrigger(
  props: ListShellFilterTriggerProps,
): React.JSX.Element | null {
  const {
    fields,
    table,
    activeFiltersCount,
    filterOpen,
    onFilterOpenChange,
    folders,
  } = useListShellContext('ListShellFilterTrigger')

  if (fields.length === 0 && !folders) return null

  return (
    <FilterTrigger
      activeFiltersCount={activeFiltersCount}
      fields={fields}
      table={table}
      folders={folders}
      isOpen={filterOpen}
      onClick={() => onFilterOpenChange(!filterOpen)}
      {...props}
    />
  )
}
