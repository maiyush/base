import {
  ArrowsDownUpIcon,
  CodeIcon,
  CodepenLogoIcon,
  GearIcon,
  InfoIcon,
  PencilIcon,
  PlusIcon,
  RobotIcon,
  StackMinusIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { ExtensionSlot } from '#/components/common/extension-slot'
import { TruncatedText } from '#/components/common/truncated-text'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { ScrollArea } from '#/components/ui/scroll-area'
import { useMenuDialog } from '#/hooks/use-menu-return-focus'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useTablePermission } from '#/hooks/use-table-permission'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE, TABLE_STYLE, TABLE_TYPE } from '#/lib/entity'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { AiAccessModal } from './ai-access-modal'
import { ApiEndpointsModal } from './api-endpoints-modal'
import { EmbedCodeDialog } from './embed-code-dialog'
import { TableFieldManagementSheet } from './field-management'
import { GroupFieldManagementSheet } from './group-rows/group-field-management-sheet'

const route = getRouteApi('/_private/tables/$slug/')

type FieldGroupSubMenuProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly originSlug: string
  readonly parentTable: WorkspaceTableShowResponse
  readonly onManageGroup: (groupSlug: string) => void
}

function FieldGroupSubMenu({
  field,
  originSlug,
  parentTable,
  onManageGroup,
}: FieldGroupSubMenuProps): React.JSX.Element {
  const permission = useTablePermission(parentTable)
  const canUpdateField = permission.can('UPDATE_FIELD')

  const group = (parentTable.groups ?? []).find(
    (g) => g.slug === field.group?.slug,
  )

  const activeFields =
    group?.fields.filter((f) => !f.trashed && !f.native) ?? []

  const groupSlug = field.group?.slug ?? field.slug

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <span className="inline-flex min-w-0 gap-1">
          <span>{m.tables_table_configuration_manage()}</span>
          <TruncatedText value={resolveFieldLabel(field)} />
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent>
          <DropdownMenuGroup>
            {permission.can('CREATE_FIELD') && (
              <DropdownMenuItem
                className="inline-flex gap-1 w-full"
                render={
                  <Link
                    to="/tables/$slug/field/new"
                    params={{ slug: originSlug }}
                    search={{ group: groupSlug }}
                  />
                }
              >
                <PlusIcon data-icon="inline-start" />
                <span>{m.tables_table_configuration_new_field()}</span>
              </DropdownMenuItem>
            )}

            {canUpdateField && (
              <DropdownMenuItem
                className="inline-flex gap-1 w-full"
                onClick={() => onManageGroup(groupSlug)}
              >
                <ArrowsDownUpIcon data-icon="inline-start" />
                <span>{m.tables_table_configuration_manage()}</span>
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>

          {canUpdateField && <DropdownMenuSeparator />}

          <DropdownMenuGroup>
            {canUpdateField &&
              activeFields.map((groupField) => (
                <DropdownMenuItem
                  key={groupField._id}
                  className="inline-flex gap-1 w-full"
                  render={
                    <Link
                      to="/tables/$slug/field/$fieldId"
                      params={{ slug: originSlug, fieldId: groupField._id }}
                      search={{ group: groupSlug }}
                    />
                  }
                >
                  <PencilIcon data-icon="inline-start" />
                  <span className="inline-flex min-w-0 gap-1">
                    <span>{m.common_edit()}</span>
                    <TruncatedText value={resolveFieldLabel(groupField)} />
                  </span>
                </DropdownMenuItem>
              ))}
          </DropdownMenuGroup>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  )
}

type TableConfigurationProps = {
  readonly tableSlug: string
}

export function TableConfigurationDropdown({
  tableSlug,
}: TableConfigurationProps): React.JSX.Element {
  const { slug } = route.useParams()

  const table = useQuery(tableQueryOptions(tableSlug))
  const permission = useTablePermission(table.data)

  const fieldSheet = useMenuDialog(createDialogHandle)
  const apiModal = useMenuDialog(createDialogHandle)
  const aiAccessModal = useMenuDialog(createDialogHandle)
  const embedDialog = useMenuDialog(createDialogHandle)
  // Group management target: the nonce remounts the Sheet (key) and reopens the
  // same group, keeping the Sheet uncontrolled (see dialog/sheet-pattern).
  const group = useRequestedTarget<string, DialogHandle>(createDialogHandle)

  const activeFields =
    table.data?.fields.filter(
      (f) => f.type !== FIELD_TYPE.FIELD_GROUP && !f.trashed && !f.native,
    ) ?? []

  const fieldGroups =
    table.data?.fields.filter(
      (f) => f.type === FIELD_TYPE.FIELD_GROUP && !f.trashed,
    ) ?? []

  const canCreateField = permission.can('CREATE_FIELD')
  const canUpdateField = permission.can('UPDATE_FIELD')
  const canUpdateTable = permission.can('UPDATE_TABLE')
  const canEditFields = canCreateField || canUpdateField
  const isTable = table.data?.type === TABLE_TYPE.TABLE

  if (!canEditFields && !canUpdateTable) {
    return <></>
  }

  return (
    <>
      {/* Uncontrolled: clicking an item (including a submenu one) closes the
          whole menu tree through the primitive itself. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <Button
              disabled={table.status === 'pending'}
              size="sm"
              className="shadow-none"
              variant="outline"
              data-testid="table-config-btn"
            />
          }
        >
          <GearIcon data-icon="inline-start" />
          <span>{m.tables_table_configuration_configuration()}</span>
        </DropdownMenuTrigger>
        {/* keepMounted: an item of the `table.fields.manage` slot opens its sheet
            from here and closes the menu; unmounting the popup would take the sheet
            with it (_doc-lib/base-ui.md#react/components/dialog, "Open from a menu"). */}
        <DropdownMenuContent
          className="mr-2 sm:mr-12 w-[calc(100vw-1rem)] max-w-xs"
          data-testid="table-config-dropdown"
          keepMounted
        >
          <DropdownMenuGroup>
            {canEditFields && (
              <DropdownMenuLabel>
                {m.tables_table_configuration_fields()}
              </DropdownMenuLabel>
            )}

            {canCreateField && (
              <DropdownMenuItem
                className="inline-flex gap-1 w-full"
                render={
                  <Link
                    to="/tables/$slug/field/new"
                    params={{ slug }}
                  />
                }
              >
                <PlusIcon data-icon="inline-start" />
                <span>{m.tables_table_configuration_new_field()}</span>
              </DropdownMenuItem>
            )}

            {canUpdateField && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-1">
                  <StackMinusIcon data-icon="inline-start" />
                  <span>{m.tables_table_configuration_manage_fields()}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent>
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        className="inline-flex gap-1 w-full"
                        onClick={fieldSheet.open}
                      >
                        <GearIcon data-icon="inline-start" />
                        <span>{m.tables_table_configuration_manage()}</span>
                      </DropdownMenuItem>

                      <ScrollArea className="max-h-60">
                        {activeFields.map((field) => (
                          <DropdownMenuItem
                            key={field._id}
                            render={
                              <Link
                                to="/tables/$slug/field/$fieldId"
                                params={{ slug, fieldId: field._id }}
                              />
                            }
                          >
                            <PencilIcon data-icon="inline-start" />
                            <span className="inline-flex min-w-0 gap-1">
                              <span>{m.common_edit()}</span>
                              <TruncatedText value={resolveFieldLabel(field)} />
                            </span>
                          </DropdownMenuItem>
                        ))}
                      </ScrollArea>
                    </DropdownMenuGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
            )}
          </DropdownMenuGroup>

          {isTable && canEditFields && (
            <React.Fragment>
              <DropdownMenuSeparator />

              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {m.tables_table_configuration_field_group()}
                </DropdownMenuLabel>
                {canCreateField && (
                  <DropdownMenuItem
                    className="inline-flex gap-1 w-full"
                    render={
                      <Link
                        to="/tables/$slug/field/new"
                        params={{ slug }}
                        search={{ 'field-type': FIELD_TYPE.FIELD_GROUP }}
                      />
                    }
                  >
                    <PlusIcon data-icon="inline-start" />
                    <span>{m.tables_table_configuration_new_group()}</span>
                  </DropdownMenuItem>
                )}

                {canUpdateField &&
                  table.status === 'success' &&
                  fieldGroups.map((field) => (
                    <FieldGroupSubMenu
                      key={field._id}
                      field={field}
                      originSlug={slug}
                      parentTable={table.data}
                      onManageGroup={group.request}
                    />
                  ))}
              </DropdownMenuGroup>
            </React.Fragment>
          )}

          {canUpdateField && table.data && (
            <React.Fragment>
              <DropdownMenuSeparator />

              <DropdownMenuGroup>
                <ExtensionSlot
                  id="table.fields.manage"
                  context={{ table: table.data, slug }}
                />
              </DropdownMenuGroup>
            </React.Fragment>
          )}

          {canUpdateTable && (
            <React.Fragment>
              <DropdownMenuSeparator />

              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {m.tables_table_configuration_general()}
                </DropdownMenuLabel>

                <DropdownMenuItem
                  className="inline-flex gap-1 w-full"
                  render={
                    <Link
                      to="/tables/$slug/detail"
                      params={{ slug }}
                    />
                  }
                >
                  <PencilIcon data-icon="inline-start" />
                  {isTable && (
                    <span>{m.tables_table_configuration_edit_table()}</span>
                  )}
                  {table.data?.type === TABLE_TYPE.FIELD_GROUP && (
                    <span>{m.tables_table_configuration_edit_group()}</span>
                  )}
                </DropdownMenuItem>

                <DropdownMenuItem
                  className="inline-flex gap-1 w-full"
                  render={
                    <Link
                      to="/tables/$slug/methods"
                      params={{ slug }}
                    />
                  }
                >
                  <CodepenLogoIcon data-icon="inline-start" />
                  <span>{m.tables_table_configuration_methods()}</span>
                </DropdownMenuItem>

                {isTable && (
                  <DropdownMenuItem
                    className="inline-flex gap-1 w-full"
                    data-testid="api-endpoints-btn"
                    onClick={apiModal.open}
                  >
                    <InfoIcon data-icon="inline-start" />
                    <span>
                      {m.tables_table_configuration_api_information()}
                    </span>
                  </DropdownMenuItem>
                )}

                {/*
                  Kanban only: the agent tools are board ones (column,
                  card, checklist, comment) and would make no sense on a list.
                  Behind UPDATE_ROW because delegating writes to an agent is
                  writing — whoever cannot write through the screen does not delegate.
                */}
                {isTable &&
                  table.data?.style === TABLE_STYLE.KANBAN &&
                  permission.can('UPDATE_ROW') && (
                    <DropdownMenuItem
                      className="inline-flex gap-1 w-full"
                      data-testid="ai-access-btn"
                      onClick={aiAccessModal.open}
                    >
                      <RobotIcon data-icon="inline-start" />
                      <span>{m.tables_table_configuration_connect_ai()}</span>
                    </DropdownMenuItem>
                  )}

                {isTable && (
                  <DropdownMenuItem
                    className="inline-flex gap-1 w-full"
                    onClick={embedDialog.open}
                  >
                    <CodeIcon data-icon="inline-start" />
                    <span>
                      {m.tables_table_configuration_generate_embed_code()}
                    </span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </React.Fragment>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Opened by the menu items through their handles; no trigger here. */}
      <ApiEndpointsModal
        opener={apiModal}
        tableSlug={tableSlug}
      />

      <AiAccessModal
        opener={aiAccessModal}
        tableSlug={tableSlug}
      />

      <EmbedCodeDialog
        opener={embedDialog}
        tableName={table.data?.name ?? tableSlug}
      />

      {table.data && (
        <TableFieldManagementSheet
          opener={fieldSheet}
          table={table.data}
        />
      )}

      {table.data && group.target && (
        <GroupFieldManagementSheet
          key={group.target.nonce}
          handle={group.handle}
          table={table.data}
          groupSlug={group.target.item}
        />
      )}
    </>
  )
}
