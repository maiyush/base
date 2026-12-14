import React from 'react'

import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import type { DialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type { Merge, WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { useGroupFieldManagement } from '../../-use-group-field-management'
import {
  FieldManagementList,
  FieldManagementRoot,
  FieldManagementTrashedList,
} from '../field-management'

type GroupFieldManagementSheetProps = Merge<
  Merge<
    React.ComponentProps<typeof SheetTrigger>,
    {
      readonly table: WorkspaceTableShowResponse
      readonly groupSlug: string
    }
  >,
  {
    /**
     * Who opens it, when there is no user click. See `createDialogHandle`
     * in `lib/dialog-handle`: a trigger mounted in the same commit does not have
     * `onClick` yet, and the caller `ref.click()` opens nothing.
     */
    readonly handle?: DialogHandle
  }
>

export function GroupFieldManagementSheet({
  ref,
  handle,
  table,
  groupSlug,
  ...rest
}: GroupFieldManagementSheetProps): React.JSX.Element {
  return (
    <Sheet handle={handle}>
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <SheetTrigger
          {...rest}
          ref={ref}
        />
      )}
      <SheetContent
        side="right"
        className="sm:max-w-lg flex flex-col gap-0 p-0"
      >
        <GroupFieldManagementSheetContent
          table={table}
          groupSlug={groupSlug}
        />
      </SheetContent>
    </Sheet>
  )
}

function GroupFieldManagementSheetContent({
  table,
  groupSlug,
}: {
  readonly table: WorkspaceTableShowResponse
  readonly groupSlug: string
}): React.JSX.Element {
  const actions = useGroupFieldManagement(table, groupSlug)

  const targetGroup = (table.groups ?? []).find((g) => g.slug === groupSlug)
  const groupName = targetGroup?.name ?? groupSlug

  const nonNativeFields = actions.fields.filter((f) => !f.native)
  const trashedCount = nonNativeFields.filter((f) => f.trashed).length

  return (
    <React.Fragment>
      <SheetHeader className="px-4 py-3 border-b shrink-0">
        <SheetTitle>
          {m.rows_group_field_management_sheet_manage_fields({ groupName })}
        </SheetTitle>
        <SheetDescription className="sr-only">
          {m.rows_group_field_management_sheet_add_edit_remove_fields_group({
            groupName,
          })}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 min-h-0 flex flex-col">
        <FieldManagementRoot actions={actions}>
          <Tabs
            defaultValue="display"
            className="w-full flex flex-col flex-1 min-h-0"
          >
            <div className="px-4 pt-4 shrink-0">
              <TabsList className="grid w-full grid-cols-3 mb-4">
                <TabsTrigger value="display">
                  {m.rows_group_field_management_sheet_list()}
                </TabsTrigger>
                <TabsTrigger value="form">
                  {m.rows_group_field_management_sheet_forms()}
                </TabsTrigger>
                <TabsTrigger
                  value="trashed"
                  disabled={trashedCount === 0}
                >
                  {m.rows_group_field_management_sheet_trash()}
                  {trashedCount > 0 && ` (${trashedCount})`}
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent
              value="display"
              className="flex flex-1 min-h-0 flex-col"
            >
              <ScrollArea className="min-h-0 flex-1">
                <div className="px-4 pb-4">
                  <FieldManagementList visibilityKey="showInList" />
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent
              value="form"
              className="flex flex-1 min-h-0 flex-col"
            >
              <ScrollArea className="min-h-0 flex-1">
                <div className="px-4 pb-4">
                  <FieldManagementList
                    visibilityKey="showInForm"
                    excludeNative
                  />
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent
              value="trashed"
              className="flex flex-1 min-h-0 flex-col"
            >
              <ScrollArea className="min-h-0 flex-1">
                <div className="px-4 pb-4">
                  <FieldManagementTrashedList excludeNative />
                </div>
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </FieldManagementRoot>
      </div>
    </React.Fragment>
  )
}
