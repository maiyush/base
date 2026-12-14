import React from 'react'

import { AspectRatio } from '#/components/ui/aspect-ratio'
import { hasLayoutCover, resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'

import { RowCardActions, RowDraftBadge } from './row-card-parts'
import { RowsEmpty } from './rows-empty'
import { TableViewCell } from './table-view-cell'
import type { LayoutTableViewProps } from './view-props'
import {
  useLayoutViewFields,
  useLayoutViewRow,
} from '../../-use-layout-view-fields'

const CARD_DETAIL_FIELDS_LIMIT = 4

export function TableCardView({
  data,
  headers,
  order,
  layoutFields,
}: LayoutTableViewProps): React.JSX.Element {
  const { slug, table, canSelect, openRow } = useLayoutViewRow()
  const { visibleHeaders, thumbField, titleField, descField } =
    useLayoutViewFields({ headers, order, layoutFields })

  // What sets the Card apart from the Gallery: a small image on the side and the other
  // list fields in "label: value" rows. The Gallery prioritizes the large
  // image and shows only title and description.
  const layoutIds = new Set(
    [thumbField, titleField, descField].map((field) => field?._id),
  )
  const detailFields = visibleHeaders
    .filter((field) => !field.native && !layoutIds.has(field._id))
    .slice(0, CARD_DETAIL_FIELDS_LIMIT)

  return (
    <div
      className="divide-y divide-border/50"
      data-testid="table-card-view"
    >
      {data.length === 0 && <RowsEmpty />}
      {data.map((row, index) => (
        // The whole card opens the record. It carries a checkbox and an actions menu
        // inside, and interactive inside interactive is invalid HTML (same reason
        // as `kanban-card`): the trigger is a SIBLING `<button>` of the content,
        // stretched over the card, and the actions go up above it.
        <article
          key={row._id}
          className="py-4 hover:bg-muted/30 rounded-xl px-2 relative"
        >
          <div className="flex gap-4">
            <div className="w-20 shrink-0 sm:w-28">
              <AspectRatio
                ratio={1}
                className="w-full overflow-hidden rounded-lg bg-muted"
              >
                {thumbField && hasLayoutCover(row, thumbField) && (
                  <TableViewCell
                    field={thumbField}
                    row={row}
                    tableSlug={slug}
                  />
                )}
                {(!thumbField || !hasLayoutCover(row, thumbField)) && (
                  <div className="size-full flex items-center justify-center text-xs text-muted-foreground">
                    {m.views_table_card_view_no_image()}
                  </div>
                )}
              </AspectRatio>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-1 min-w-0 flex-1">
                  <RowDraftBadge row={row} />
                  <div className="text-base font-semibold truncate">
                    {titleField && (
                      <TableViewCell
                        field={titleField}
                        row={row}
                        tableSlug={slug}
                      />
                    )}
                    {!titleField && (
                      <span className="text-muted-foreground">
                        {m.common_untitled()}
                      </span>
                    )}
                  </div>

                  {descField && (
                    <div className="text-sm text-muted-foreground line-clamp-2">
                      <TableViewCell
                        field={descField}
                        row={row}
                        tableSlug={slug}
                      />
                    </div>
                  )}

                  {detailFields.length > 0 && (
                    <dl className="mt-2 flex flex-col gap-1 text-sm">
                      {detailFields.map((field) => (
                        <div
                          key={field._id}
                          className="flex min-w-0 gap-2"
                        >
                          <dt className="shrink-0 text-muted-foreground">
                            {resolveFieldLabel(field, 'list')}:
                          </dt>
                          <dd className="min-w-0 truncate">
                            <TableViewCell
                              field={field}
                              row={row}
                              tableSlug={slug}
                            />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
                <div className="relative z-raised">
                  <RowCardActions
                    row={row}
                    index={index}
                    slug={slug}
                    table={table}
                    canSelect={canSelect}
                  />
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label={m.views_table_card_view_open_record()}
            className="absolute inset-0 z-cover cursor-pointer rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => openRow(row._id)}
          />
        </article>
      ))}
    </div>
  )
}
