import {
  CaretDownIcon,
  FilePlusIcon,
  GoogleDriveLogoIcon,
  SlidersIcon,
} from '@phosphor-icons/react'
import React from 'react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { useMenuDialog } from '#/hooks/use-menu-return-focus'
import { createDialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { GoogleDriveCreateDialog } from './google-drive-create-dialog'
import { GoogleDriveMappingDialog } from './google-drive-mapping-dialog'
import { useGoogleDrive } from '../../-use-google-drive'

type GoogleDriveInsertMenuProps = {
  readonly slug: string
  readonly table: WorkspaceTableShowResponse
  /** UPDATE_TABLE: who may map the fields. */
  readonly canMap: boolean
}

/**
 * The Google Drive options of "Inserir": pick files, create a document and map the fields.
 * Hidden while the integration is off in the settings.
 */
export function GoogleDriveInsertMenu({
  slug,
  table,
  canMap,
}: GoogleDriveInsertMenuProps): React.JSX.Element | null {
  const drive = useGoogleDrive(slug, table)
  const createDialog = useMenuDialog(createDialogHandle)
  const mappingDialog = useMenuDialog(createDialogHandle)

  if (!drive.enabled) return null

  /** Without a mapped title there is no row to build: send who can map to the dialog. */
  function whenMapped(action: () => void): void {
    if (drive.mapped) {
      action()
      return
    }
    if (canMap) {
      mappingDialog.open()
      return
    }
    toast.error(m.tables_google_drive_mapping_required())
  }

  return (
    <React.Fragment>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shadow-none"
              disabled={drive.busy}
              aria-label={m.tables_google_drive_menu_label()}
              data-testid="google-drive-menu-btn"
            />
          }
        >
          {drive.busy && <Spinner data-icon="inline-start" />}
          {!drive.busy && <GoogleDriveLogoIcon data-icon="inline-start" />}
          <span className="hidden sm:inline">
            {m.tables_google_drive_menu_label()}
          </span>
          <CaretDownIcon data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          data-testid="google-drive-menu-content"
        >
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => whenMapped(() => void drive.pickAndInsert())}
              data-testid="google-drive-pick"
            >
              <GoogleDriveLogoIcon data-icon="inline-start" />
              <span>{m.tables_google_drive_pick()}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => whenMapped(createDialog.open)}
              data-testid="google-drive-create"
            >
              <FilePlusIcon data-icon="inline-start" />
              <span>{m.tables_google_drive_create()}</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          {canMap && (
            <React.Fragment>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  onClick={mappingDialog.open}
                  data-testid="google-drive-map"
                >
                  <SlidersIcon data-icon="inline-start" />
                  <span>{m.tables_google_drive_map()}</span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </React.Fragment>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <GoogleDriveCreateDialog
        opener={createDialog}
        busy={drive.busy}
        onCreate={drive.createDocument}
      />
      {canMap && (
        <GoogleDriveMappingDialog
          opener={mappingDialog}
          table={table}
        />
      )}
    </React.Fragment>
  )
}
