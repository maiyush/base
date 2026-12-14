import { CaretDownIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { relationshipLinksQueryOptions } from '#/integrations/tanstack-query/queries/relationship'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { resolveRelationshipLabel } from '#/lib/relationship-label'
import { readRows } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { RelationshipRowsDataTable } from './relationship-rows-data-table'
import { TableRowBadgeList } from '../table-cells/table-row-badge-list'

/** Chips visible on the detail before the "+K" summary. */
const MAX_DETAIL_CHIPS = 8

type RelatedChip = {
  readonly _id: string
  readonly label: string
}

type RelationshipDetailFieldProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly record: WorkspaceRowShowResponse
  readonly parentTableSlug: string
  readonly canEdit: boolean
  readonly label: string
}

/**
 * The relationship on the record detail: the linked ones as chips with a link
 * to the record, as on the form. The management table (link, create,
 * edit, unlink, paginate) sits behind "Gerenciar", closed at first.
 */
export function RelationshipDetailField({
  field,
  record,
  parentTableSlug,
  canEdit,
  label,
}: RelationshipDetailFieldProps): React.JSX.Element {
  const relConfig = field.relationship
  const relatedSlug = relConfig?.table?.slug ?? ''
  const relatedTable = useQuery(tableQueryOptions(relatedSlug))

  // Same key as the management table first page: opening "Gerenciar"
  // reuses the cache instead of fetching again.
  const linksQuery = useQuery(
    relationshipLinksQueryOptions({
      tableSlug: parentTableSlug,
      relationshipId: relConfig?.relationshipId ?? '',
      side: relConfig?.side ?? 'source',
      recordId: String(record._id ?? ''),
      page: 1,
      perPage: 10,
    }),
  )

  // The record projection brings the linked ones already populated (only their first
  // page); the total comes from the links listing.
  const chips: Array<RelatedChip> = []
  for (const item of readRows(record[field.slug])) {
    chips.push({
      _id: String(item._id ?? ''),
      label: resolveRelationshipLabel(
        item,
        relConfig,
        relatedTable.data?.fields,
      ),
    })
  }

  const total = linksQuery.data?.meta.total ?? chips.length
  const outsideProjection = Math.max(total - chips.length, 0)

  let manageLabel: string = m.rows_relationship_view_in_table()
  if (canEdit) manageLabel = m.rows_relationship_manage()

  return (
    <Collapsible
      data-slot="relationship-detail-field"
      className="flex flex-col gap-2"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {chips.length === 0 && total === 0 && (
          <span className="text-sm text-muted-foreground">
            {m.fields_relationship_detail_field_no_linked_record()}
          </span>
        )}
        {chips.length > 0 && (
          <TableRowBadgeList
            values={chips}
            max={MAX_DETAIL_CHIPS}
            getKey={(item) => item._id}
            renderLabel={(item) => (
              <Link
                to="/tables/$slug/row/$rowId"
                params={{ slug: relatedSlug, rowId: item._id }}
                state={{ rowView: true }}
                className="hover:underline"
              >
                {item.label}
              </Link>
            )}
          />
        )}
        {chips.length > 0 && outsideProjection > 0 && (
          <span className="text-xs text-muted-foreground">
            {m.fields_relationship_detail_field_more({ outsideProjection })}
          </span>
        )}
        {/* With no chip at all (the record came without the linked ones populated),
            "and 1 more" had no "first" to add to (audit 2026-10-26): it says the
            total, and Manage shows which ones. */}
        {chips.length === 0 && total > 0 && (
          <span
            data-testid="relationship-detail-total"
            className="text-xs text-muted-foreground"
          >
            {m.fields_relationship_detail_field_total({ count: total })}
          </span>
        )}
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-0 [&[data-panel-open]>svg]:rotate-180"
            />
          }
        >
          {manageLabel}
          <span className="sr-only"> {label}</span>
          <CaretDownIcon
            data-icon="inline-end"
            className="transition-transform"
          />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent>
        <RelationshipRowsDataTable
          field={field}
          record={record}
          parentTableSlug={parentTableSlug}
          canEdit={canEdit}
        />
      </CollapsibleContent>
    </Collapsible>
  )
}
