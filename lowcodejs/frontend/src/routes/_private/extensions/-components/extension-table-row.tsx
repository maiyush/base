import { WarningIcon } from '@phosphor-icons/react'
import React from 'react'

import { TableCell, TableRow } from '#/components/ui/table'
import { EXTENSION_TYPE } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import type { ExtensionEntryProps } from './extension-card'
import {
  ConfigRouteLink,
  ConfigurePluginButton,
  ExtensionToggle,
  TypeBadge,
  getTableScopeLabel,
} from './extension-card'

export function ExtensionTableRow({
  extension,
  canConfigurePlugins,
  onConfigureTableScope,
  onConfigureRowAccess,
}: ExtensionEntryProps): React.JSX.Element {
  const tableScopeLabel = getTableScopeLabel(extension)

  return (
    <TableRow data-testid={`extension-table-row-${extension._id}`}>
      <TableCell className="min-w-72">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 font-medium">
            <span>{extension.name}</span>
            {!extension.available && (
              <React.Fragment>
                <WarningIcon
                  aria-hidden
                  className="size-4 text-destructive"
                />
                <span className="sr-only">{m.common_unavailable()}</span>
              </React.Fragment>
            )}
          </div>
          <div className="max-w-xl text-sm text-muted-foreground whitespace-normal">
            {extension.description ?? m.common_no_description()}
          </div>
        </div>
      </TableCell>
      <TableCell>
        <TypeBadge type={extension.type} />
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-1">
          <div className="font-mono text-xs">{extension.pkg}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {extension.extensionId}
          </div>
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground">
        v{extension.version}
      </TableCell>
      <TableCell className="text-muted-foreground">
        {extension.author ?? '-'}
      </TableCell>
      <TableCell>
        {tableScopeLabel && <span className="text-sm">{tableScopeLabel}</span>}
        {!tableScopeLabel && <span className="text-muted-foreground">-</span>}
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <ExtensionToggle
            extension={extension}
            testId={`extension-table-toggle-${extension._id}`}
          />
        </div>
      </TableCell>
      <TableCell className="text-right">
        {extension.type === EXTENSION_TYPE.PLUGIN && canConfigurePlugins && (
          <ConfigurePluginButton
            extension={extension}
            onConfigureTableScope={onConfigureTableScope}
            onConfigureRowAccess={onConfigureRowAccess}
            testId={`extension-table-configure-${extension._id}`}
          />
        )}

        {extension.type !== EXTENSION_TYPE.PLUGIN && extension.configRoute && (
          <ConfigRouteLink
            to={extension.configRoute}
            testId={`extension-table-config-route-${extension._id}`}
          />
        )}
      </TableCell>
    </TableRow>
  )
}
