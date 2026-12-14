import { CaretDownIcon, PencilIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { useRequiredContext } from '#/hooks/use-required-context'
import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { cn } from '#/lib/cn'
import type { DocBlock } from '#/lib/document-helpers'
import { getRowLeafId, getStr } from '#/lib/document-helpers'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { hasRowValue } from '#/lib/row-read'
import { pickLabelField, resolveFieldLabel, rowTitle } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { DocumentAddRowLink, DocumentHeadingRow } from './document-heading-row'
import { renderFieldCell } from '../table-cells/field-cell-renderers'
import { TableRowTextLongCell } from '../table-cells/table-row-text-long-cell'

const route = getRouteApi('/_private/tables/$slug/')

type DocumentRowContextValue = {
  readonly leafId: string | null
  readonly leafLabel: string
  readonly headingLevel?: number
  readonly headingActions: React.ReactNode
}

const DocumentRowContext = React.createContext<DocumentRowContextValue | null>(
  null,
)

/** The row section header; only the first row of each section mounts it. */
export function DocumentRowHeading(): React.JSX.Element {
  const { leafId, leafLabel, headingLevel, headingActions } =
    useRequiredContext(DocumentRowContext, 'DocumentRowHeading', 'DocumentRow')
  return (
    <DocumentHeadingRow
      id={`sec-${leafId}`}
      level={headingLevel ?? 2}
      actions={headingActions}
    >
      {leafLabel}
    </DocumentHeadingRow>
  )
}

type DocumentRowProps = {
  readonly row: WorkspaceRowShowResponse
  readonly blocks: ReadonlyArray<DocBlock>
  readonly indentPx: number
  readonly leafLabel?: string | null
  readonly headingLevel?: number
  readonly categorySlug: string
  /** The section header (`DocumentRowHeading`), on its first row. */
  readonly children?: React.ReactNode
}

function hasFieldValue(
  field: WorkspaceFieldShowResponse,
  row: WorkspaceRowShowResponse,
): boolean {
  return hasRowValue(row[field.slug])
}

export function DocumentRow({
  row,
  blocks,
  indentPx,
  leafLabel,
  headingLevel,
  categorySlug,
  children,
}: DocumentRowProps): React.JSX.Element {
  const { slug } = route.useParams()

  const leafId = getRowLeafId(row, categorySlug)

  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)
  const { isFieldVisible } = useFieldVisibility()

  // Memo on the same inputs `extraFields` below already used: the loose `Set`
  // was born new on every render and could not go into its key.
  function computeDocBlockSlugs(): {
    docBlockSlugs: Set<string>
    fallbackTitle: string | null
  } {
    const slugs = new Set<string>()
    let hasBlockTitle = false
    for (const b of blocks) {
      if (b.titleField) {
        slugs.add(b.titleField.slug)
        if (getStr(row[b.titleField.slug]).trim()) hasBlockTitle = true
      }
      if (b.bodyField) slugs.add(b.bodyField.slug)
    }

    // A record without a category has no section header, and without a block title
    // only "Mais informacoes" was left. Falls back to the record title (the same as the
    // detail header), and its field leaves the extras list.
    let title: string | null = null
    if (!leafLabel && !hasBlockTitle && table.data) {
      title = rowTitle(table.data, row)
      if (title) slugs.add(pickLabelField(table.data).slug)
    }
    return { docBlockSlugs: slugs, fallbackTitle: title }
  }
  const { docBlockSlugs, fallbackTitle } = computeDocBlockSlugs()

  function computeExtraFields(): Array<WorkspaceFieldShowResponse> {
    if (!table.data) return []
    const fields = table.data.fields.filter(
      (field) =>
        !field.trashed &&
        !field.native &&
        isFieldVisible(field, 'detail') &&
        !docBlockSlugs.has(field.slug) &&
        field.slug !== categorySlug,
    )
    // The filter above is `isFieldVisible(field, 'detail')`; the order must come
    // from the same tab. It came from `fieldOrderList`, so dragging in "details"
    // changed nothing here and dragging in "list" touched a detail screen.
    return sortFieldsFor(table.data, 'detail', fields)
  }
  const extraFields = computeExtraFields()

  let headingActions: React.ReactNode = undefined
  if (permission.can('CREATE_ROW') && leafId) {
    headingActions = (
      <DocumentAddRowLink
        slug={slug}
        category={leafId}
      />
    )
  }

  return (
    <article
      data-slot="document-row"
      style={{ marginLeft: indentPx }}
      className="my-6 relative"
    >
      <div className="flex flex-col gap-4">
        {leafLabel && (
          <DocumentRowContext
            value={{ leafId, leafLabel, headingLevel, headingActions }}
          >
            {children}
          </DocumentRowContext>
        )}
        <div className="relative pr-8">
          {permission.can('UPDATE_ROW') && (
            <div className="absolute top-0 right-0 no-print">
              <Link
                to="/tables/$slug/row/$rowId/edit"
                params={{ slug, rowId: row._id }}
                className={cn(
                  buttonVariants({
                    variant: 'ghost',
                    size: 'icon',
                    className: 'cursor-pointer',
                  }),
                )}
                data-slot="button"
                aria-label={m.views_document_row_edit_record()}
                // `size="icon"` (32px): `p-0` without a size left 18x32 on the
                // phone, below the 24px touch target.
              >
                <PencilIcon />
              </Link>
            </div>
          )}
          {fallbackTitle && (
            <h2 className="text-base font-semibold leading-none text-foreground">
              {fallbackTitle}
            </h2>
          )}
          {blocks.map((b) => {
            let title = ''
            if (b.titleField) title = getStr(row[b.titleField.slug]).trim()

            let body = ''
            if (b.bodyField) {
              body = getStr(row[b.bodyField.slug]).trim()
            }
            // Without a body the title is still the record: the block vanished entirely and the
            // record without a category showed only as "Mais informacoes".
            if (!body && !title) return null

            return (
              <section
                key={`${row._id}-${b.id}`}
                className="grid gap-2"
              >
                {title && (
                  <h2 className="text-base font-semibold leading-none text-foreground">
                    {title}
                  </h2>
                )}
                {b.bodyField && body && (
                  <TableRowTextLongCell
                    field={b.bodyField}
                    row={row}
                  />
                )}
              </section>
            )
          })}
          <DocumentRowExtraFields
            fields={extraFields}
            row={row}
            tableSlug={slug}
          />
        </div>
      </div>
    </article>
  )
}

/**
 * The fields that are not a document block. A single one shows open; two or more
 * sit behind "Mais informacoes".
 */
function DocumentRowExtraFields({
  fields,
  row,
  tableSlug,
}: {
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly row: WorkspaceRowShowResponse
  readonly tableSlug: string
}): React.JSX.Element | null {
  const extraItem = (field: WorkspaceFieldShowResponse): React.JSX.Element => (
    <DescriptionItem
      key={field._id}
      label={resolveFieldLabel(field, 'detail')}
      className="gap-0"
    >
      {renderFieldCell({
        field,
        row,
        tableSlug,
        variant: 'nested',
      })}
    </DescriptionItem>
  )
  const visibleExtra = fields.filter((field) => hasFieldValue(field, row))
  const [onlyExtra] = visibleExtra
  if (!onlyExtra) return null
  if (visibleExtra.length === 1) {
    return (
      <DescriptionList className="mt-2 [&_dt]:text-xs [&_dt]:text-muted-foreground">
        {extraItem(onlyExtra)}
      </DescriptionList>
    )
  }
  return (
    <Collapsible className="mt-2">
      <CollapsibleTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className="-ml-2 cursor-pointer text-muted-foreground hover:text-foreground data-panel-open:[&>svg]:rotate-180"
          />
        }
      >
        <CaretDownIcon
          data-icon="inline-start"
          className="transition-transform"
        />
        {m.views_document_row_more_information()}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1.5">
        <DescriptionList className="gap-1 [&_dt]:text-xs [&_dt]:text-muted-foreground">
          {visibleExtra.map(extraItem)}
        </DescriptionList>
      </CollapsibleContent>
    </Collapsible>
  )
}
