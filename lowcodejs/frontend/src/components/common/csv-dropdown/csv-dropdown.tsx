import { DownloadIcon, FileXlsIcon, UploadIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { m } from '#/paraglide/messages.js'

type CsvDropdownProps = {
  /** Import action. When missing, the "Importar" option is not shown. */
  readonly onImport?: () => void
  /** Export action. When missing, the "Exportar" option is not shown. */
  readonly onExport?: () => void
  /** Shows a spinner and disables the export option while exporting. */
  readonly exportPending?: boolean
  readonly disabled?: boolean
  readonly label?: string
  readonly testId?: string
}

/**
 * Reusable CSV actions dropdown (Importar / Exportar), in the same visual
 * pattern as the table Configuração dropdown. Generic: each module passes
 * its own actions through `onImport` / `onExport`.
 */
export function CsvDropdown({
  onImport,
  onExport,
  exportPending = false,
  disabled = false,
  label = 'CSV',
  testId = 'csv-dropdown',
}: CsvDropdownProps): React.JSX.Element | null {
  if (!onImport && !onExport) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shadow-none"
            disabled={disabled}
            data-testid={`${testId}-btn`}
          />
        }
      >
        <FileXlsIcon data-icon="inline-start" />
        <span>{label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        data-testid={`${testId}-content`}
      >
        <DropdownMenuGroup>
          {onImport && (
            <DropdownMenuItem
              onClick={onImport}
              data-testid={`${testId}-import`}
            >
              <UploadIcon data-icon="inline-start" />
              <span>{m.common_import()}</span>
            </DropdownMenuItem>
          )}
          {onExport && (
            <DropdownMenuItem
              disabled={exportPending}
              onClick={onExport}
              data-testid={`${testId}-export`}
            >
              {exportPending && <Spinner data-icon="inline-start" />}
              {!exportPending && <DownloadIcon data-icon="inline-start" />}
              <span>{m.common_export()}</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
