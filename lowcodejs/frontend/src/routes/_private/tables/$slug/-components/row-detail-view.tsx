import {
  ArchiveBoxIcon,
  CaretDownIcon,
  PencilIcon,
  ShareNetworkIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import type { QueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { TableRowHtmlContentField } from '#/components/common/dynamic-field/table-row-html-content-field'
import {
  PermanentDeleteCancel,
  PermanentDeleteChallenge,
  PermanentDeleteConfirm,
  PermanentDeleteConfirmDialog,
  PermanentDeleteDescription,
  PermanentDeleteFooter,
  PermanentDeleteHeader,
  PermanentDeleteTitle,
  PermanentDeleteWarning,
} from '#/components/common/permanent-delete-confirm-dialog'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useRowRestoreMutation,
  useRowUpdateTrashMutation,
  useTableRowDeleteMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { FIELD_TYPE } from '#/lib/entity'
import {
  TABLE_LIST_SELECTOR,
  focusAfterRemoval,
} from '#/lib/focus-after-removal'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { resolveFieldLabel, rowConfirmName } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RelationshipDetailField } from './relationship-management'
import { renderFieldCell } from './table-cells/field-cell-renderers'
import { TableRowFieldGroupCell } from './table-cells/table-row-field-group-cell'

type RowDetailViewProps = {
  readonly table: WorkspaceTableShowResponse
  readonly data: WorkspaceRowShowResponse
  readonly onBack: () => Promise<void>
  readonly onShare: () => void
}

/** The field cell on the detail; the fixed HTML text is the only one outside the map. */
function renderCell(
  field: WorkspaceFieldShowResponse,
  row: WorkspaceRowShowResponse,
  tableSlug: string,
): React.JSX.Element {
  if (field.type === FIELD_TYPE.HTML_CONTENT) {
    return <TableRowHtmlContentField field={field} />
  }
  return renderFieldCell({ field, row, tableSlug, variant: 'nested' })
}

export function RowDetailView({
  table,
  data,
  onBack,
  onShare,
}: RowDetailViewProps): React.JSX.Element {
  const permission = useTablePermission(table)

  const slug = table.slug
  const rowId = data._id

  /**
   * Trash and deletion leave the detail **before** touching the cache: with it
   * mounted the invalidation refetched the record GET, the API answers 404 and the
   * screen swapped the success toast for "Houve um erro ao buscar dados do
   * registro" (ROW-08). Focus goes to the listing, because the trigger left with the
   * detail (FE-163). Permanently deleted, the detail leaves the cache too.
   */
  async function leaveDetail(
    client: QueryClient,
    message: string,
    dropDetail: boolean,
  ): Promise<void> {
    toast.success(message)
    await onBack()
    focusAfterRemoval(null, TABLE_LIST_SELECTOR)
    if (dropDetail) {
      client.removeQueries({ queryKey: queryKeys.rows.detail(slug, rowId) })
    }
    await invalidateResources(client, [['rows', slug]])
  }

  const trashMutation = useRowUpdateTrashMutation({
    onSuccess: (_data, _variables, _onMutateResult, { client }) =>
      leaveDetail(
        client,
        m.feedback_row_detail_view_record_moved_trash(),
        false,
      ),
  })

  const restoreMutation = useRowRestoreMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['rows', slug]])
      toast.success(m.rows_row_detail_view_record_restored())
    },
  })

  const deleteMutation = useTableRowDeleteMutation({
    onSuccess: (_data, _variables, _onMutateResult, { client }) =>
      leaveDetail(
        client,
        m.feedback_row_detail_view_record_permanently_deleted(),
        true,
      ),
  })

  const { isFieldVisible } = useFieldVisibility()

  const visibleFields: Array<WorkspaceFieldShowResponse> = sortFieldsFor(
    table,
    'detail',
    table.fields.filter((f) => !f.trashed && isFieldVisible(f, 'detail')),
  )

  // Simple fields and relationships stay in the body, in the
  // `fieldOrderDetail` order (#28: the relationship always went to a section at the end,
  // ignoring the configured order). Groups go in tabs (§10.2).
  const mainFields: Array<WorkspaceFieldShowResponse> = visibleFields.filter(
    (f) => f.type !== FIELD_TYPE.FIELD_GROUP && !f.native,
  )

  // The natives (creator, created at, ...) are metadata: they go to the end, in a
  // closed Collapsible, and do not compete for the top with the user fields.
  const nativeFields: Array<WorkspaceFieldShowResponse> = visibleFields.filter(
    (f) => f.type !== FIELD_TYPE.FIELD_GROUP && f.native === true,
  )

  const groupFields: Array<WorkspaceFieldShowResponse> = visibleFields.filter(
    (f) => f.type === FIELD_TYPE.FIELD_GROUP,
  )

  // The tab open at first is the first group one.
  const [firstGroupField] = groupFields

  const canUpdateRow = permission.can('UPDATE_ROW')

  // A RELATIONSHIP field is always materialized (pivot) after the §11 migrations: the
  // linked ones become chips with a link, and the editable management table
  // (link/unlink through /links) opens through "Gerenciar". If the
  // relationshipId is missing (it should not be), shows an empty state asking for the migration.
  function renderRelationshipTab(
    field: WorkspaceFieldShowResponse,
  ): React.JSX.Element {
    const relConfig = field.relationship
    if (!relConfig?.relationshipId || !relConfig?.side) {
      // Whoever uses it sees the generic warning (#37); whoever operates fixes it through migration
      // 16 (backfill-relationship-endpoint-flags).
      return (
        <Empty className="border p-4">
          <EmptyHeader>
            <EmptyDescription>
              {m.rows_row_detail_view_relationship_unavailable()}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )
    }
    return (
      <RelationshipDetailField
        field={field}
        record={data}
        parentTableSlug={slug}
        canEdit={canUpdateRow && data.trashedAt == null}
        label={resolveFieldLabel(field, 'detail')}
      />
    )
  }

  return (
    <React.Fragment>
      <div className="shrink-0 px-2 pb-2 flex flex-row items-center justify-end gap-1">
        {data.status === 'draft' && (
          <Badge
            variant="warning"
            className="mr-auto"
          >
            {m.common_draft()}
          </Badge>
        )}
        {/* Share lives in the same group as the record actions. */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="row-share-btn"
          onClick={onShare}
        >
          <ShareNetworkIcon data-icon="inline-start" />
          <span>{m.common_share()}</span>
        </Button>

        {/* Trash and restore are UPDATE_ROW in the API, as on the listing; only
            the permanent deletion is REMOVE_ROW. */}
        {data.trashedAt == null && canUpdateRow && (
          <ConfirmDialog
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
              >
                <TrashIcon data-icon="inline-start" />
                <span>{m.common_move_to_trash()}</span>
              </Button>
            }
            isPending={trashMutation.status === 'pending'}
            onConfirm={(close): void => {
              trashMutation.mutate({ slug, rowId }, { onSuccess: close })
            }}
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.rows_row_detail_view_move_trash({
                  value: rowConfirmName(table, data),
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.rows_row_detail_view_when_confirm_record_moved_trash()}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_confirm()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        )}

        {data.trashedAt != null && canUpdateRow && (
          <ConfirmDialog
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
              >
                <ArchiveBoxIcon data-icon="inline-start" />
                <span>{m.common_restore()}</span>
              </Button>
            }
            isPending={restoreMutation.status === 'pending'}
            onConfirm={(close): void => {
              restoreMutation.mutate({ slug, rowId }, { onSuccess: close })
            }}
          >
            <ConfirmDialogHeader>
              <ConfirmDialogTitle>
                {m.rows_row_detail_view_restore_trash({
                  value: rowConfirmName(table, data),
                })}
              </ConfirmDialogTitle>
              <ConfirmDialogDescription>
                {m.rows_row_detail_view_when_confirm_record_restored_trash()}
              </ConfirmDialogDescription>
            </ConfirmDialogHeader>
            <ConfirmDialogFooter>
              <ConfirmDialogCancel />
              <ConfirmDialogConfirm>{m.common_confirm()}</ConfirmDialogConfirm>
            </ConfirmDialogFooter>
          </ConfirmDialog>
        )}

        {data.trashedAt != null && permission.canPurgeRow && (
          <PermanentDeleteConfirmDialog
            render={
              <Button
                type="button"
                variant="destructive"
                size="sm"
              >
                <TrashIcon data-icon="inline-start" />
                <span>{m.common_delete_permanently()}</span>
              </Button>
            }
            itemsCount={1}
            isPending={deleteMutation.isPending}
            onConfirm={(close): void => {
              deleteMutation.mutate({ slug, rowId }, { onSuccess: close })
            }}
            testId="delete-row-dialog"
          >
            <PermanentDeleteHeader>
              <PermanentDeleteTitle>
                {m.rows_row_detail_view_delete_permanently({
                  value: rowConfirmName(table, data),
                })}
              </PermanentDeleteTitle>
              <PermanentDeleteDescription>
                {m.rows_row_detail_view_action_irreversible_record_permanently_deleted()}
              </PermanentDeleteDescription>
            </PermanentDeleteHeader>
            <PermanentDeleteWarning />
            <PermanentDeleteChallenge />
            <PermanentDeleteFooter>
              <PermanentDeleteCancel />
              <PermanentDeleteConfirm>
                {m.common_delete_permanently()}
              </PermanentDeleteConfirm>
            </PermanentDeleteFooter>
          </PermanentDeleteConfirmDialog>
        )}

        {data.trashedAt == null && canUpdateRow && (
          <Button
            size="sm"
            data-testid="row-edit-btn"
            nativeButton={false}
            render={
              <Link
                role={undefined}
                to="/tables/$slug/row/$rowId/edit"
                params={{ slug, rowId }}
              />
            }
          >
            <PencilIcon data-icon="inline-start" />
            <span>{m.common_edit()}</span>
          </Button>
        )}
      </div>

      <section
        className="flex-1 flex flex-col min-h-0 overflow-auto"
        data-testid="row-detail-view"
      >
        <DescriptionList className="p-4">
          {mainFields.map((field): React.JSX.Element => (
            <DescriptionItem
              key={field._id}
              label={resolveFieldLabel(field, 'detail')}
            >
              {field.type === FIELD_TYPE.RELATIONSHIP &&
                renderRelationshipTab(field)}
              {field.type !== FIELD_TYPE.RELATIONSHIP &&
                renderCell(field, data, slug)}
            </DescriptionItem>
          ))}
        </DescriptionList>

        {data.trashedAt != null && (
          <Alert
            variant="warning"
            className="m-4 w-auto"
          >
            <AlertDescription>
              {m.rows_row_detail_view_record_trash()}
            </AlertDescription>
          </Alert>
        )}

        {firstGroupField && (
          <div className="flex flex-col gap-2 pt-4 border-t p-4">
            <p className="text-sm font-semibold text-muted-foreground">
              {m.rows_row_detail_view_groups()}
            </p>
            <Tabs defaultValue={firstGroupField._id}>
              <TabsList className="flex-wrap h-auto">
                {groupFields.map((field): React.JSX.Element => (
                  <TabsTrigger
                    key={field._id}
                    value={field._id}
                  >
                    {resolveFieldLabel(field, 'detail')}
                  </TabsTrigger>
                ))}
              </TabsList>
              {groupFields.map((field): React.JSX.Element => (
                <TabsContent
                  key={field._id}
                  value={field._id}
                  className="pt-2"
                >
                  <TableRowFieldGroupCell
                    row={data}
                    field={field}
                    tableSlug={slug}
                    table={table}
                    variant="detail"
                  />
                </TabsContent>
              ))}
            </Tabs>
          </div>
        )}

        {nativeFields.length > 0 && (
          <Collapsible className="border-t p-4">
            <CollapsibleTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-between px-0 text-sm font-semibold text-muted-foreground hover:bg-transparent hover:text-foreground [&[data-panel-open]>svg]:rotate-180"
                />
              }
            >
              {m.rows_row_detail_view_record_information()}
              <CaretDownIcon
                data-icon="inline-end"
                className="transition-transform"
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <DescriptionList className="pt-4 sm:grid-cols-2">
                {nativeFields.map((field): React.JSX.Element => (
                  <DescriptionItem
                    key={field._id}
                    label={resolveFieldLabel(field, 'detail')}
                  >
                    {renderCell(field, data, slug)}
                  </DescriptionItem>
                ))}
              </DescriptionList>
            </CollapsibleContent>
          </Collapsible>
        )}
      </section>

      {/* No 'Voltar' footer in read mode: it repeated the header arrow. */}
    </React.Fragment>
  )
}
