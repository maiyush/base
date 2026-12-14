import type { Icon } from '@phosphor-icons/react'
import {
  GearIcon,
  PackageIcon,
  PuzzlePieceIcon,
  WarningIcon,
  WrenchIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import React from 'react'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Separator } from '#/components/ui/separator'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useExtensionToggleMutation } from '#/integrations/tanstack-query/mutations/extension'
import { cn } from '#/lib/cn'
import { EXTENSION_TYPE } from '#/lib/entity'
import { EXTENSION_TYPE_LABEL } from '#/lib/labels'
import { writeFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorExtensionShowResponse,
  Merge,
} from '@lowcodejs/shared'

import { ConfiguredTablesList } from './row-access'

export const ROW_ACCESS_PLUGIN_KEY = 'core:row-access'

export function isRowAccessPlugin(
  extension: AdministratorExtensionShowResponse,
): boolean {
  return `${extension.pkg}:${extension.extensionId}` === ROW_ACCESS_PLUGIN_KEY
}

const EXTENSION_TYPE_ICON = {
  PLUGIN: PuzzlePieceIcon,
  MODULE: PackageIcon,
  TOOL: WrenchIcon,
} satisfies Record<AdministratorExtensionShowResponse['type'], Icon>

export function TypeBadge({
  type,
}: {
  readonly type: AdministratorExtensionShowResponse['type']
}): React.JSX.Element {
  const Icon = EXTENSION_TYPE_ICON[type]

  return (
    <Badge variant="secondary">
      <Icon data-icon="inline-start" />
      {EXTENSION_TYPE_LABEL[type]()}
    </Badge>
  )
}

export function getTableScopeLabel(
  extension: AdministratorExtensionShowResponse,
): string | null {
  if (extension.type !== EXTENSION_TYPE.PLUGIN) return null
  if (extension.tableScope.mode === 'all')
    return m.extensions_scope_all_tables()
  const count = extension.tableScope.tableIds.length
  if (extension.tableScope.mode === 'none' || count === 0) {
    return m.extensions_scope_no_tables()
  }
  return m.extensions_extension_card_selected_tables({ count: count })
}

// Card and table row are the same item in two formats: they get the extension
// and both configuration callbacks, and differ only in layout.

export type ExtensionEntryProps = {
  readonly extension: AdministratorExtensionShowResponse
  readonly canConfigurePlugins: boolean
  readonly onConfigureTableScope: (
    extension: AdministratorExtensionShowResponse,
  ) => void
  readonly onConfigureRowAccess: (
    extension: AdministratorExtensionShowResponse,
    initialTableId?: string,
  ) => void
}

/** The extension toggle, with the success and error notices (card and row). */
function useToggleExtension(
  extension: AdministratorExtensionShowResponse,
): ReturnType<typeof useExtensionToggleMutation> {
  return useExtensionToggleMutation(
    writeFeedback(
      queryKeys.extensions.all,
      (data) => {
        let message = m.feedback_extension_card_extension_turned_off()
        if (data.enabled) message = m.feedback_extension_card_extension_turned()
        return [message, extension.name]
      },
      m.feedback_extension_card_error_toggling_extension(),
    ),
  )
}

/** The plugin "Configurar": row-access has its own screen, the rest the scope. */
function configurePlugin(
  extension: AdministratorExtensionShowResponse,
  onConfigureTableScope: ExtensionEntryProps['onConfigureTableScope'],
  onConfigureRowAccess: ExtensionEntryProps['onConfigureRowAccess'],
): void {
  if (isRowAccessPlugin(extension)) {
    onConfigureRowAccess(extension)
    return
  }
  onConfigureTableScope(extension)
}

/** The extension on/off, with the mutation spinner (card and row). */
export function ExtensionToggle({
  extension,
  testId,
}: {
  readonly extension: AdministratorExtensionShowResponse
  readonly testId: string
}): React.JSX.Element {
  const toggle = useToggleExtension(extension)
  const isPending = toggle.status === 'pending'

  return (
    <React.Fragment>
      {isPending && <Spinner />}
      <Switch
        checked={extension.enabled}
        disabled={isPending || !extension.available}
        onCheckedChange={(enabled) =>
          toggle.mutate({ _id: extension._id, enabled })
        }
        data-testid={testId}
        aria-label={m.extensions_extension_card_enable_named({
          name: extension.name,
        })}
      />
    </React.Fragment>
  )
}

/** The plugin "Configurar" (scope or row-access), on the card and on the row. */
export function ConfigurePluginButton({
  extension,
  onConfigureTableScope,
  onConfigureRowAccess,
  testId,
}: Merge<
  Pick<
    ExtensionEntryProps,
    'extension' | 'onConfigureTableScope' | 'onConfigureRowAccess'
  >,
  { readonly testId: string }
>): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="cursor-pointer"
      onClick={() =>
        configurePlugin(extension, onConfigureTableScope, onConfigureRowAccess)
      }
      data-testid={testId}
    >
      <GearIcon data-icon="inline-start" />
      {m.extensions_extension_card_configure()}
    </Button>
  )
}

/** The module/tool "Configurar": the manifest configuration route. */
export function ConfigRouteLink({
  to,
  testId,
}: {
  readonly to: string
  readonly testId: string
}): React.JSX.Element {
  return (
    <Link
      to={to}
      className={cn(
        buttonVariants({
          variant: 'outline',
          size: 'sm',
          className: 'cursor-pointer',
        }),
      )}
      data-slot="button"
      data-testid={testId}
    >
      <GearIcon data-icon="inline-start" />
      {m.extensions_extension_card_configure()}
    </Link>
  )
}

export function ExtensionCard({
  extension,
  canConfigurePlugins,
  onConfigureTableScope,
  onConfigureRowAccess,
}: ExtensionEntryProps): React.JSX.Element {
  const tableScopeLabel = getTableScopeLabel(extension)
  const hasFooter =
    extension.type === EXTENSION_TYPE.PLUGIN || Boolean(extension.configRoute)

  return (
    <Card
      data-testid={`extension-card-${extension._id}`}
      className="flex min-w-0 flex-col"
    >
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <span className="truncate">{extension.name}</span>
          <TypeBadge type={extension.type} />
        </CardTitle>
        <CardDescription>
          {extension.description ?? m.common_no_description()}
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <ExtensionToggle
            extension={extension}
            testId={`extension-toggle-${extension._id}`}
          />
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-2 text-sm text-muted-foreground">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <span>v{extension.version}</span>
          {extension.author && <span>• {extension.author}</span>}
        </div>

        {!extension.available && (
          <Alert variant="destructive">
            <WarningIcon />
            <AlertDescription>
              {m.extensions_extension_card_unavailable_manifest_not_found_current()}
            </AlertDescription>
          </Alert>
        )}

        {isRowAccessPlugin(extension) &&
          extension.tableScope.mode === 'specific' &&
          extension.tableScope.tableIds.length > 0 && (
            <div className="flex flex-col gap-2">
              <Separator />
              <ConfiguredTablesList
                tableIds={extension.tableScope.tableIds}
                onClick={(tableId) => onConfigureRowAccess(extension, tableId)}
              />
            </div>
          )}
      </CardContent>

      {/* The footer sticks to the card bottom (mt-auto): on the grid, the
          configure buttons sit at the same height on every card of the row. */}
      {hasFooter && (
        <CardFooter className="mt-auto border-t text-sm text-muted-foreground">
          {extension.type === EXTENSION_TYPE.PLUGIN && (
            <div className="flex w-full items-center justify-between gap-2">
              <div>
                <span className="text-xs uppercase tracking-wide">
                  {m.extensions_extension_card_scope()}
                </span>
                <div className="text-foreground">{tableScopeLabel}</div>
              </div>
              {canConfigurePlugins && (
                <ConfigurePluginButton
                  extension={extension}
                  onConfigureTableScope={onConfigureTableScope}
                  onConfigureRowAccess={onConfigureRowAccess}
                  testId={`extension-configure-${extension._id}`}
                />
              )}
            </div>
          )}

          {extension.type !== EXTENSION_TYPE.PLUGIN &&
            extension.configRoute && (
              <div className="flex w-full items-center justify-end gap-2">
                <ConfigRouteLink
                  to={extension.configRoute}
                  testId={`extension-config-route-${extension._id}`}
                />
              </div>
            )}
        </CardFooter>
      )}
    </Card>
  )
}
