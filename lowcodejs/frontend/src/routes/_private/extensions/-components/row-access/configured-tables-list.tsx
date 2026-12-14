import { CaretDownIcon, GearIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { useTablesById } from '#/hooks/use-users-by-id'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

type Props = {
  readonly tableIds: ReadonlyArray<string>
  readonly onClick: (tableId: string) => void
}

const VISIBLE_LIMIT = 5
const NONE: ReadonlyMap<string, WorkspaceTableShowResponse> = new Map()

/**
 * Compact list of the tables configured by the row-access plugin.
 *
 * Resolves the name through the configured tables themselves (`useTablesById`), not through the
 * first page of `/tables/paginated`: a table outside it showed as the
 * end of the id ("aedcf0"). An id the listing does not return (deleted table, or
 * in the trash) does not show — never the raw id.
 * Shows up to VISIBLE_LIMIT badges; the excess goes to a "+N mais" dropdown.
 */
export function ConfiguredTablesList({
  tableIds,
  onClick,
}: Props): React.JSX.Element | null {
  const tablesById = useTablesById(tableIds, NONE)

  const labels = tableIds.flatMap((id) => {
    const label = tablesById.get(id)?.name
    if (!label) return []
    return [{ id, label }]
  })

  if (labels.length === 0) return null

  const visible = labels.slice(0, VISIBLE_LIMIT)
  const overflow = labels.slice(VISIBLE_LIMIT)

  return (
    <>
      <p className="text-xs uppercase tracking-wide mb-2 flex items-center gap-2">
        {m.extensions_configured_tables_list_configured_tables()}
        <span className="font-mono text-meta text-muted-foreground">
          ({labels.length})
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {visible.map(({ id, label }) => (
          <Button
            key={id}
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onClick(id)}
            className="max-w-45"
            title={m.extensions_configured_tables_list_edit_config({ label })}
          >
            <GearIcon
              data-icon="inline-start"
              className="opacity-70"
            />
            <span className="truncate">{label}</span>
          </Button>
        ))}

        {overflow.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                />
              }
            >
              {m.extensions_configured_tables_list_more({
                count: overflow.length,
              })}
              <CaretDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="max-h-72 overflow-y-auto"
            >
              <DropdownMenuGroup>
                {overflow.map(({ id, label }) => (
                  <DropdownMenuItem
                    key={id}
                    onClick={() => onClick(id)}
                    className="text-xs"
                  >
                    <GearIcon className="opacity-70" />
                    <span className="truncate max-w-50">{label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </>
  )
}
