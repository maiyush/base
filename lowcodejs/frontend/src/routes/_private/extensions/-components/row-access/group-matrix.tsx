import React from 'react'

import { Checkbox } from '#/components/ui/checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { toggleItem } from '#/lib/selection'
import { m } from '#/paraglide/messages.js'
import type { AdministratorUserGroupShowResponse } from '@lowcodejs/shared'

type GroupMatrixProps = {
  readonly values: ReadonlyArray<string>
  /** Value mapped to the groupIds that may see that value. */
  readonly matrix: Record<string, Array<string>>
  readonly groups: ReadonlyArray<AdministratorUserGroupShowResponse>
  readonly onChange: (matrix: Record<string, Array<string>>) => void
  readonly disabled?: boolean
}

/**
 * Value×group matrix: rows = visibility values, columns = real system groups.
 * Each cell = checkbox marking whether that group sees that value.
 *
 * Note: MASTER and ADMINISTRATOR are bypassed on the backend; there is no need
 * to force them here. The informative note below makes that clear to the user.
 */
export function GroupMatrix({
  values,
  matrix,
  groups,
  onChange,
  disabled,
}: GroupMatrixProps): React.JSX.Element {
  function toggle(value: string, groupId: string): void {
    onChange({ ...matrix, [value]: toggleItem(matrix[value] ?? [], groupId) })
  }

  if (groups.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {m.extensions_group_matrix_no_group_found_create_groups()}{' '}
        <span className="font-mono">/groups</span>{' '}
        {m.extensions_group_matrix_configure_matrix()}
      </p>
    )
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/30 hover:bg-muted/30">
            <TableHead className="px-3">{m.common_group()}</TableHead>
            {values.map((value) => (
              <TableHead
                key={value}
                className="px-3 text-center font-mono text-xs"
              >
                {value}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => (
            <TableRow key={group._id}>
              <TableCell className="px-3 font-medium">
                <span
                  className="truncate max-w-40 block"
                  title={group.name}
                >
                  {group.name}
                </span>
              </TableCell>
              {values.map((value) => {
                const allowed = (matrix[value] ?? []).includes(group._id)
                return (
                  <TableCell
                    key={value}
                    className="px-3 text-center"
                  >
                    <Checkbox
                      checked={allowed}
                      disabled={disabled}
                      onCheckedChange={() => toggle(value, group._id)}
                      aria-label={m.extensions_group_matrix_group_sees({
                        name: group.name,
                        value,
                      })}
                    />
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="px-3 py-2 text-xs text-muted-foreground">
        {m.extensions_group_matrix_master_administrator_always_have_access()}
      </p>
    </div>
  )
}
