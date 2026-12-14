import React from 'react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { SelectItemData } from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import { useTableUpdateMutation } from '#/integrations/tanstack-query/mutations/table'
import type { DialogHandle } from '#/lib/dialog-handle'
import { GoogleDriveTable } from '#/lib/google-drive'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type {
  GoogleDriveFields,
  Merge,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { GoogleDriveMapping } from './google-drive-mapping'
import { tableOrderPayload } from '../../-use-table-field-management'

/** The sentinel of "Não mapear": a Select value cannot be `null`. */
const NONE = '__none__'

type GoogleDriveMappingDialogProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  { readonly table: WorkspaceTableShowResponse }
>

/** "Mapear metadados do Drive": which field of the list receives each metadata (slide 3). */
export function GoogleDriveMappingDialog({
  opener,
  table,
}: GoogleDriveMappingDialogProps): React.JSX.Element {
  return (
    <Dialog handle={opener.handle}>
      <DialogContent
        finalFocus={opener.finalFocus}
        className="sm:max-w-2xl"
        data-testid="google-drive-mapping-dialog"
      >
        <GoogleDriveMappingContent
          table={table}
          onDone={() => opener.handle.close()}
        />
      </DialogContent>
    </Dialog>
  )
}

function GoogleDriveMappingContent({
  table,
  onDone,
}: {
  readonly table: WorkspaceTableShowResponse
  readonly onDone: () => void
}): React.JSX.Element {
  const [mapping, setMapping] = React.useState<GoogleDriveFields>(
    GoogleDriveTable.mappingOf(table),
  )

  const update = useTableUpdateMutation({
    async onSuccess(_table, _variables, _onMutateResult, { client }) {
      await client.invalidateQueries({ queryKey: queryKeys.tables.all })
      toast.success(m.tables_google_drive_mapping_saved())
      onDone()
    },
    onError(error): void {
      handleApiError(error, { context: m.tables_google_drive_mapping_error() })
    },
  })

  function choose(key: keyof GoogleDriveFields, value: string | null): void {
    let fieldId = value
    if (value === NONE) fieldId = null
    setMapping((current) => ({ ...current, [key]: fieldId }))
  }

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{m.tables_google_drive_mapping_title()}</DialogTitle>
        <DialogDescription>
          {m.tables_google_drive_mapping_description()}
        </DialogDescription>
      </DialogHeader>

      <div
        className="grid grid-cols-[1fr_1.2fr_auto] items-center gap-x-4 gap-y-2 text-sm"
        data-testid="google-drive-mapping-table"
      >
        <span className="font-medium text-muted-foreground">
          {m.tables_google_drive_mapping_header_metadata()}
        </span>
        <span className="font-medium text-muted-foreground">
          {m.tables_google_drive_mapping_header_field()}
        </span>
        <span className="font-medium text-muted-foreground">
          {m.tables_google_drive_mapping_header_type()}
        </span>

        {GoogleDriveMapping.ROWS.map((row) => {
          const items: ReadonlyArray<SelectItemData> = [
            { value: NONE, label: m.tables_google_drive_mapping_none() },
            ...GoogleDriveMapping.candidates(table.fields, row).map(
              (field) => ({ value: field._id, label: field.name }),
            ),
          ]

          return (
            <React.Fragment key={row.key}>
              <span>{row.label()}</span>
              <Select
                items={items}
                value={mapping[row.key] ?? NONE}
                onValueChange={(value) => choose(row.key, value)}
              >
                <SelectTrigger data-testid={`google-drive-mapping-${row.key}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent />
              </Select>
              <span className="text-muted-foreground">{row.typeLabel()}</span>
            </React.Fragment>
          )
        })}
      </div>

      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          {m.common_cancel()}
        </DialogClose>
        <Button
          disabled={update.isPending || !mapping.name}
          onClick={() =>
            // The table PUT wants the whole table (name, methods…): the mapping alone was a 422.
            update.mutate({
              ...tableOrderPayload(table),
              googleDriveFields: mapping,
            })
          }
          data-testid="google-drive-mapping-save"
        >
          {update.isPending && <Spinner data-icon="inline-start" />}
          {m.tables_google_drive_mapping_save()}
        </Button>
      </DialogFooter>
    </React.Fragment>
  )
}
