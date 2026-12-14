import * as React from 'react'

import { PermissionBindingSelect } from '#/components/common/selectors/permission-binding-select'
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
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Switch } from '#/components/ui/switch'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import type { DialogHandle } from '#/lib/dialog-handle'
import { nobodyBinding } from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import type {
  Category,
  CategoryPermissions,
  PermissionBinding,
} from '@lowcodejs/shared'

type FolderAction = keyof CategoryPermissions

const ACTIONS = [
  {
    action: 'VIEW_ROW',
    get label(): string {
      return m.tables_files_permission_view_label()
    },
    get help(): string {
      return m.tables_files_permission_view_help()
    },
  },
  {
    action: 'UPDATE_ROW',
    get label(): string {
      return m.tables_files_permission_update_label()
    },
    get help(): string {
      return m.tables_files_permission_update_help()
    },
  },
] as const satisfies ReadonlyArray<{
  action: FolderAction
  label: string
  help: string
}>

type FilesFolderPermissionsDialogProps = {
  readonly handle: DialogHandle
  readonly folder: Category | null
  readonly isPending: boolean
  readonly onSave: (permissions: CategoryPermissions, close: () => void) => void
}

/**
 * "Gerenciar permissões" of a folder: who sees and who edits its items. An
 * item in several folders is seen by whoever sees any of them; the table
 * owner always sees everything.
 */
export function FilesFolderPermissionsDialog({
  handle,
  folder,
  isPending,
  onSave,
}: FilesFolderPermissionsDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      <DialogContent
        className="sm:max-w-lg"
        data-testid="files-folder-permissions-dialog"
      >
        {folder && (
          <FolderPermissionsForm
            folder={folder}
            isPending={isPending}
            onSave={onSave}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function FolderPermissionsForm({
  folder,
  isPending,
  onSave,
}: {
  readonly folder: Category
  readonly isPending: boolean
  readonly onSave: FilesFolderPermissionsDialogProps['onSave']
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const [permissions, setPermissions] = React.useState<CategoryPermissions>(
    folder.permissions ?? {},
  )

  function setAction(
    action: FolderAction,
    binding: PermissionBinding | null,
  ): void {
    setPermissions((previous) => ({ ...previous, [action]: binding }))
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSave(permissions, close)
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {m.tables_files_permissions_title({ label: folder.label })}
        </DialogTitle>
        <DialogDescription>
          {m.tables_files_permissions_description()}
        </DialogDescription>
      </DialogHeader>
      <div className="grid flex-1 auto-rows-min gap-6 px-4 py-4">
        <FieldGroup>
          {ACTIONS.map(({ action, label, help }) => {
            const binding = permissions[action] ?? null
            const switchId = `folder-permission-${action}`
            return (
              <Field
                key={action}
                className="gap-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <FieldLabel htmlFor={switchId}>{label}</FieldLabel>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span>{m.tables_files_permission_restrict()}</span>
                    <Switch
                      id={switchId}
                      checked={binding !== null}
                      onCheckedChange={(checked) =>
                        setAction(action, (checked && nobodyBinding()) || null)
                      }
                    />
                  </div>
                </div>
                {binding && (
                  <PermissionBindingSelect
                    value={binding}
                    onValueChange={(next) => setAction(action, next)}
                  />
                )}
                <FieldDescription className="text-xs">
                  {binding && help}
                  {!binding && m.tables_files_permission_inherited_help()}
                </FieldDescription>
              </Field>
            )
          })}
        </FieldGroup>
      </div>
      <DialogFooter>
        <Button
          type="submit"
          disabled={isPending}
          data-testid="files-folder-permissions-save"
        >
          {m.common_save()}
        </Button>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
      </DialogFooter>
    </form>
  )
}
