import type * as React from 'react'

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import type { DialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { FieldManagementRoot, FieldManagementTabs } from './field-management'
import { useTableFieldManagement } from '../../-use-table-field-management'

type TableFieldManagementSheetProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  { readonly table: WorkspaceTableShowResponse }
>

export function TableFieldManagementSheet({
  opener,
  table,
}: TableFieldManagementSheetProps): React.JSX.Element {
  return (
    <Sheet handle={opener.handle}>
      <SheetContent
        finalFocus={opener.finalFocus}
        side="right"
        className="sm:max-w-lg flex flex-col gap-0 p-0"
      >
        <SheetHeader className="px-4 py-3 border-b shrink-0">
          <SheetTitle>
            {m.fields_table_field_management_sheet_manage_fields()}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {m.fields_table_field_management_sheet_add_edit_remove_table_fields()}
          </SheetDescription>
        </SheetHeader>

        <TableFieldManagementSheetContent table={table} />
      </SheetContent>
    </Sheet>
  )
}

function TableFieldManagementSheetContent({
  table,
}: {
  readonly table: WorkspaceTableShowResponse
}): React.JSX.Element {
  const actions = useTableFieldManagement(table)

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <FieldManagementRoot actions={actions}>
        <FieldManagementTabs />
      </FieldManagementRoot>
    </div>
  )
}
