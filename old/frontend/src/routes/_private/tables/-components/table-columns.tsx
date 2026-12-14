import { CopyIcon } from '@phosphor-icons/react'
import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'

import {
  DataTableDate,
  DataTableText,
  sortableColumn,
} from '#/components/common/table'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { copyTableLink } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { ActionsCell } from './table-actions-cell'

/** The route id, for the sorting headers. */
const ROUTE_ID = '/_private/tables/'

export const columns: Array<
  ColumnDef<DataTableFeatures, WorkspaceTableShowResponse>
> = [
  {
    id: 'name',
    accessorKey: 'name',
    // The name is what is read on the list; the slug is a secondary reference.
    size: 320,
    ...sortableColumn(ROUTE_ID, m.menus_type_table, 'order-name'),
    cell: ({ row }) => (
      <div className="flex min-w-0 items-center gap-2">
        <Avatar
          size="lg"
          className="rounded-md after:rounded-md"
        >
          <AvatarImage
            src={row.original.logo?.url}
            alt={m.tables_table_columns_logo_table({ name: row.original.name })}
          />
          {/* No logo: the initial, not a broken-image icon on every row
              (it read as an error; `_standards/frontend.md` §10.8). */}
          <AvatarFallback
            className="rounded-md font-medium text-muted-foreground"
            aria-hidden="true"
          >
            {row.original.name.trim().charAt(0).toLocaleUpperCase()}
          </AvatarFallback>
        </Avatar>
        <span
          className="min-w-0 truncate font-medium"
          title={row.original.name}
        >
          {row.original.name}
        </span>
      </div>
    ),
  },
  {
    id: 'slug',
    accessorKey: 'slug',
    size: 180,
    ...sortableColumn(ROUTE_ID, m.tables_column_link, 'order-link'),
    cell: ({ getValue }): React.ReactElement => {
      const slug = getValue<string>()
      return (
        <div className="flex min-w-0 items-center gap-1">
          <code
            className="min-w-0 truncate text-xs text-muted-foreground"
            title={`/${slug}`}
          >
            /{slug}
          </code>
          <Button
            variant="ghost"
            size="icon-xs"
            className="shrink-0"
            aria-label={m.common_copy_link()}
            onClick={(e) => {
              e.stopPropagation()
              void copyTableLink(slug)
            }}
          >
            <CopyIcon />
          </Button>
        </div>
      )
    },
  },
  {
    id: 'owner',
    accessorFn: (row) => row.owner?.name,
    ...sortableColumn(ROUTE_ID, m.logs_table_history_created, 'order-owner'),
    cell: ({ getValue }) => (
      <DataTableText
        text={getValue<string | undefined>()}
        className="text-sm text-muted-foreground"
      />
    ),
  },
  {
    id: 'createdAt',
    accessorKey: 'createdAt',
    ...sortableColumn(ROUTE_ID, m.common_created_at, 'order-created-at'),
    cell: ({ getValue }): React.ReactElement => {
      return <DataTableDate value={getValue<string | undefined>()} />
    },
  },
  {
    id: 'actions',
    enableHiding: false,
    enableResizing: false,
    size: 80,
    cell: ({ row }) => <ActionsCell table={row.original} />,
  },
]
