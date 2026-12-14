import { ArrowRightIcon, PlusIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { TruncatedText } from '#/components/common/truncated-text'
import { AspectRatio } from '#/components/ui/aspect-ratio'
import { buttonVariants } from '#/components/ui/button'
import { Card, CardContent, CardFooter } from '#/components/ui/card'
import { cn } from '#/lib/cn'
import { FIELD_TYPE } from '#/lib/entity'
import { hasLayoutCover, resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { RowCardActions, RowDraftBadge } from './row-card-parts'
import { RowsEmpty } from './rows-empty'
import { TableViewCell } from './table-view-cell'
import type { LayoutTableViewProps } from './view-props'
import {
  useLayoutViewFields,
  useLayoutViewRow,
} from '../../-use-layout-view-fields'
import { renderFieldCell } from '../table-cells/field-cell-renderers'
import { TableRowFileCell } from '../table-cells/table-row-file-cell'

type RenderGridCellProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly row: WorkspaceRowShowResponse
  readonly tableSlug: string
  readonly isThumb?: boolean
}

function RenderGridCell({
  field,
  row,
  tableSlug,
  isThumb = false,
}: RenderGridCellProps): React.JSX.Element {
  // A field outside the row: the same label with "-" as the other card views.
  if (!(field.slug in row)) {
    return (
      <TableViewCell
        field={field}
        row={row}
        tableSlug={tableSlug}
      />
    )
  }

  const renderContent = (): React.JSX.Element => {
    // The gallery never drew the natives (dashed) and the file outside the cover
    // is the thumbnails grid (`isGallery`), not the card cover.
    if (field.native) {
      return <span className="text-muted-foreground text-sm">-</span>
    }
    if (field.type === FIELD_TYPE.FILE) {
      return (
        <TableRowFileCell
          field={field}
          row={row}
          isGallery={!isThumb}
          isCardOrMosaic={isThumb}
        />
      )
    }
    return renderFieldCell({ field, row, tableSlug, variant: 'card' })
  }

  // The cover takes the whole 4:3 box, without a label on top: with the label and the
  // wrapper without height the image did not fill and `object-cover` did not act.
  if (isThumb) {
    return <div className="h-full">{renderContent()}</div>
  }

  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium text-muted-foreground">
        <TruncatedText value={resolveFieldLabel(field)} />
      </span>
      {renderContent()}
    </div>
  )
}

export function TableGridView({
  data,
  headers,
  order,
  layoutFields,
}: LayoutTableViewProps): React.ReactElement {
  const { slug, table, canSelect, canCreate } = useLayoutViewRow()
  const { thumbField, titleField, descField } = useLayoutViewFields({
    headers,
    order,
    layoutFields,
  })

  return (
    <div
      className="@container p-4"
      data-testid="table-grid-view"
    >
      {data.length === 0 && <RowsEmpty />}
      <div className="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4 gap-4">
        {data.map((row, index) => (
          <Card
            key={row._id}
            className="p-0"
          >
            <AspectRatio
              ratio={4 / 3}
              className="w-full bg-muted overflow-hidden"
            >
              {thumbField && hasLayoutCover(row, thumbField) && (
                <RenderGridCell
                  field={thumbField}
                  row={row}
                  tableSlug={slug}
                  isThumb
                />
              )}
              {/* A record without a cover has the same marker as the gallery without a cover
                  field, not the field label with "-". */}
              {(!thumbField || !hasLayoutCover(row, thumbField)) && (
                <div className="size-full flex items-center justify-center text-xs text-muted-foreground">
                  {m.views_table_grid_view_no_image()}
                </div>
              )}
            </AspectRatio>
            <CardContent className="p-3 flex flex-col gap-1">
              <RowDraftBadge row={row} />
              <div className="font-semibold leading-tight line-clamp-2">
                {titleField && (
                  <RenderGridCell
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
                  <RenderGridCell
                    field={descField}
                    row={row}
                    tableSlug={slug}
                  />
                </div>
              )}
            </CardContent>
            <CardFooter className="inline-flex justify-between items-center p-1">
              <RowCardActions
                row={row}
                index={index}
                slug={slug}
                table={table}
                canSelect={canSelect}
                checkboxClassName="pl-1"
              />
              <Link
                to="/tables/$slug/row/$rowId"
                params={{ slug, rowId: row._id }}
                className={cn(
                  buttonVariants({ variant: 'ghost', className: 'p-0' }),
                )}
                data-slot="button"
              >
                <span>{m.views_table_grid_view_view_details()}</span>
                <ArrowRightIcon data-icon="inline-end" />
              </Link>
            </CardFooter>
          </Card>
        ))}

        {canCreate && (
          <Card className="border-dashed flex items-center justify-center min-h-32">
            <Link
              to="/tables/$slug/row/new"
              params={{ slug }}
              className={cn(
                buttonVariants({
                  variant: 'ghost',
                  className: 'flex flex-col gap-2 size-full',
                }),
              )}
              data-slot="button"
            >
              <PlusIcon
                data-icon="inline-start"
                className="text-muted-foreground"
              />
              <span className="text-muted-foreground">
                {m.views_table_grid_view_record()}
              </span>
            </Link>
          </Card>
        )}
      </div>
    </div>
  )
}
