import React from 'react'

import { AspectRatio } from '#/components/ui/aspect-ratio'
import { hasLayoutCover } from '#/lib/table'
import { m } from '#/paraglide/messages.js'

import { RowCardActions, RowDraftBadge } from './row-card-parts'
import { RowsEmpty } from './rows-empty'
import { TableViewCell } from './table-view-cell'
import type { LayoutTableViewProps } from './view-props'
import {
  useLayoutViewFields,
  useLayoutViewRow,
} from '../../-use-layout-view-fields'

export function TableMosaicView({
  data,
  headers,
  order,
  layoutFields,
}: LayoutTableViewProps): React.JSX.Element {
  const { slug, table, canSelect, openRow } = useLayoutViewRow()
  const { thumbField, titleField, descField } = useLayoutViewFields({
    headers,
    order,
    layoutFields,
  })

  return (
    <div className="@container">
      {data.length === 0 && <RowsEmpty />}
      <div
        className="gap-x-4 columns-1 @md:columns-2 @3xl:columns-3 @5xl:columns-4"
        data-testid="table-mosaic-view"
      >
        {data.map((row, index) => (
          // The whole card opens the record. It carries a checkbox and an actions menu
          // inside, and interactive inside interactive is invalid HTML (same reason
          // as `kanban-card`): the trigger is a SIBLING `<button>` of the content,
          // stretched over the card, and the actions go up above it.
          <article
            key={row._id}
            className="mb-4 break-inside-avoid rounded-2xl border border-border/60 bg-background shadow-sm overflow-hidden hover:bg-muted/20 relative"
          >
            <div className="w-full bg-muted">
              {thumbField && hasLayoutCover(row, thumbField) && (
                <TableViewCell
                  field={thumbField}
                  row={row}
                  tableSlug={slug}
                />
              )}
              {/* A record without a cover has the same "sem imagem" as the Gallery and the
                  Card, not the "-" of the empty cell. */}
              {(!thumbField || !hasLayoutCover(row, thumbField)) && (
                <AspectRatio
                  ratio={4 / 3}
                  className="w-full flex items-center justify-center text-xs text-muted-foreground"
                >
                  {m.views_table_mosaic_view_no_image()}
                </AspectRatio>
              )}
            </div>

            <div className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <RowDraftBadge row={row} />
                  <div className="font-semibold leading-tight line-clamp-2">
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

              {descField && (
                <div className="mt-1 text-sm text-muted-foreground line-clamp-3">
                  <TableViewCell
                    field={descField}
                    row={row}
                    tableSlug={slug}
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              aria-label={m.views_table_mosaic_view_open_record()}
              className="absolute inset-0 z-cover cursor-pointer rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => openRow(row._id)}
            />
          </article>
        ))}
      </div>
    </div>
  )
}
