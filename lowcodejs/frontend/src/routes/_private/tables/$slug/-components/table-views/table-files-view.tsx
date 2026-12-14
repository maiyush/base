import {
  ClockCounterClockwiseIcon,
  CopyIcon,
  DotsThreeIcon,
  DownloadIcon,
  EyeIcon,
  FileArchiveIcon,
  FileAudioIcon,
  FileDocIcon,
  FileIcon,
  FileImageIcon,
  FilePdfIcon,
  FileVideoIcon,
  FileXlsIcon,
  FolderSimpleIcon,
  InfoIcon,
  LinkIcon,
  PencilSimpleIcon,
  ShareNetworkIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useRouter } from '@tanstack/react-router'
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
  createConfirmHandle,
} from '#/components/common/confirm-dialog'
import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '#/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useRowFavoriteMutation,
  useRowUpdateTrashMutation,
  useTableRowBulkCategoryMutation,
  useTableRowBulkUpdateMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { rowFavoritesQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { cn } from '#/lib/cn'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { ROW_STATUS } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { formatDateShort } from '#/lib/i18n'
import { headerSorterNativesLast } from '#/lib/layout-pickers'
import { readText } from '#/lib/row-read'
import { copyText, rowShareUrl } from '#/lib/share'
import { downloadStorage } from '#/lib/storage-url'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { collectColumnCandidates } from './field-columns'
import {
  RowSelectAllCheckbox,
  RowSelectCheckbox,
  selectRowLabel,
  useRowSelection,
} from './row-selection'
import { RowsEmpty } from './rows-empty'
import type { TableViewProps } from './view-props'
import { FilesHistoryDialog } from '../files/files-history-dialog'
import type { FilesHistoryTarget } from '../files/files-history-dialog'
import type { FileKind } from '../files/files-layout'
import {
  FILES_ROW_DRAG_TYPE,
  fileKind,
  filesFields,
  rowStorage,
} from '../files/files-layout'
import { FilesContextActions, FilesDropdownActions } from '../files/files-menu'
import type { FilesMenuAction } from '../files/files-menu'
import {
  FilesFolderPickDialog,
  FilesPreviewDialog,
  FilesRenameDialog,
} from '../files/files-row-dialogs'
import type { FolderPickMode } from '../files/files-row-dialogs'
import { renderFieldCell } from '../table-cells/field-cell-renderers'

const KIND_ICON = {
  pdf: FilePdfIcon,
  image: FileImageIcon,
  video: FileVideoIcon,
  audio: FileAudioIcon,
  sheet: FileXlsIcon,
  doc: FileDocIcon,
  archive: FileArchiveIcon,
  other: FileIcon,
} satisfies Record<FileKind, Icon>

const KIND_COLOR = {
  pdf: 'text-red-600',
  image: 'text-emerald-600',
  video: 'text-violet-600',
  audio: 'text-pink-600',
  sheet: 'text-green-700',
  doc: 'text-blue-600',
  archive: 'text-amber-600',
  other: 'text-muted-foreground',
} satisfies Record<FileKind, string>

type FolderPickTarget = {
  readonly mode: FolderPickMode
  readonly row: WorkspaceRowShowResponse
}

/** The item name: the title field, or the file name. */
function rowName(
  row: WorkspaceRowShowResponse,
  titleSlug: string,
  fileField?: WorkspaceFieldShowResponse,
): string {
  const title = readText(row[titleSlug])?.trim()
  if (title) return title
  return rowStorage(row, fileField)?.originalName ?? m.tables_files_no_name()
}

/**
 * The Documents layout: the items of the open folder (the folder lives in the
 * "Pastas" tab of the sidebar and in the URL), with an icon by file kind,
 * creator, last change and the other list fields. Each row drags onto a
 * folder and has the same menu on the "..." and on the right click.
 */
export function TableFilesView({
  data,
  headers,
  order,
  table,
  tableSlug: slug,
}: Pick<
  TableViewProps,
  'data' | 'headers' | 'order' | 'table' | 'tableSlug'
>): React.JSX.Element {
  const router = useRouter()
  const permission = useTablePermission(table)
  const selection = useRowSelection()
  const { isFieldVisible } = useFieldVisibility()
  const { folderField, fileField, titleSlug } = filesFields(table)
  const canUpdateRow = permission.can('UPDATE_ROW')
  const favorites = useQuery(rowFavoritesQueryOptions(slug))
  const favoriteIds = React.useMemo(
    () => new Set(favorites.data?.ids ?? []),
    [favorites.data],
  )

  // The other list fields, without the ones the row already draws (name,
  // file, folders) and without the natives, which become Criador and Última
  // modificação.
  const extraFields = React.useMemo(() => {
    const drawn = new Set([titleSlug, fileField?.slug, folderField?.slug])
    return collectColumnCandidates(headers, undefined, isFieldVisible)
      .map(({ field }) => field)
      .filter((field) => !field.native && !drawn.has(field.slug))
      .sort(headerSorterNativesLast(order))
  }, [headers, order, isFieldVisible, titleSlug, fileField, folderField])

  const previewRequest = useRequestedTarget<
    WorkspaceRowShowResponse,
    DialogHandle
  >(createDialogHandle)
  const renameRequest = useRequestedTarget<
    WorkspaceRowShowResponse,
    DialogHandle
  >(createDialogHandle)
  const pickRequest = useRequestedTarget<FolderPickTarget, DialogHandle>(
    createDialogHandle,
  )
  const trashRequest = useRequestedTarget<
    WorkspaceRowShowResponse,
    ConfirmHandle
  >(createConfirmHandle)
  const historyRequest = useRequestedTarget<FilesHistoryTarget, DialogHandle>(
    createDialogHandle,
  )

  async function refreshRows(
    client: Parameters<typeof invalidateResources>[0],
  ): Promise<void> {
    await invalidateResources(client, [['rows', slug]])
  }

  const renameRow = useTableRowUpdateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await refreshRows(client)
      toast.success(m.tables_files_item_renamed())
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_renaming_item() })
    },
  })
  const moveRow = useTableRowBulkUpdateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await refreshRows(client)
      toast.success(m.tables_files_item_moved())
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_moving_item() })
    },
  })
  const copyRow = useTableRowBulkCategoryMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await refreshRows(client)
      toast.success(m.tables_files_item_copied_to_folder())
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_copying_item() })
    },
  })
  const favoriteRow = useRowFavoriteMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      await refreshRows(client)
      let title = m.tables_files_removed_from_favorites()
      if (result.favorite) title = m.tables_files_added_to_favorites()
      toast.success(title)
    },
    onError(error) {
      handleApiError(error, {
        context: m.tables_files_error_updating_favorites(),
      })
    },
  })
  const trashRow = useRowUpdateTrashMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await refreshRows(client)
      toast.success(m.tables_files_item_sent_to_trash())
    },
    onError(error) {
      handleApiError(error, {
        context: m.tables_files_error_sending_to_trash(),
      })
    },
  })

  function openRow(row: WorkspaceRowShowResponse): void {
    void router.navigate({
      to: '/tables/$slug/row/$rowId',
      params: { slug, rowId: row._id },
    })
  }

  function actionsFor(
    row: WorkspaceRowShowResponse,
  ): ReadonlyArray<FilesMenuAction> {
    const storage = rowStorage(row, fileField)
    const link = rowShareUrl(slug, row)
    const name = rowName(row, titleSlug, fileField)
    const actions: Array<FilesMenuAction> = []

    if (storage) {
      actions.push(
        {
          key: 'preview',
          label: m.tables_files_preview(),
          icon: EyeIcon,
          onClick: () => previewRequest.request(row),
        },
        {
          key: 'download',
          label: m.common_download(),
          icon: DownloadIcon,
          onClick: () => void downloadStorage(storage),
        },
      )
    }
    actions.push(
      {
        key: 'link',
        label: m.tables_files_get_link(),
        icon: LinkIcon,
        onClick: () =>
          void copyText(link, { title: m.tables_files_link_copied() }),
      },
      {
        key: 'share',
        label: m.common_share(),
        icon: ShareNetworkIcon,
        onClick: () => void shareRow(name, link),
      },
      {
        key: 'history',
        label: m.tables_files_version_history(),
        icon: ClockCounterClockwiseIcon,
        onClick: () =>
          historyRequest.request({
            rowId: row._id,
            name,
            fileFieldId: fileField?._id ?? null,
          }),
      },
    )
    if (canUpdateRow && row.trashedAt == null) {
      actions.push({
        key: 'rename',
        label: m.tables_files_rename(),
        icon: PencilSimpleIcon,
        separated: true,
        onClick: () => renameRequest.request(row),
      })
      if (folderField) {
        actions.push(
          {
            key: 'move',
            label: m.tables_files_move_to_ellipsis(),
            icon: FolderSimpleIcon,
            onClick: () => pickRequest.request({ mode: 'move', row }),
          },
          {
            key: 'copy',
            label: m.tables_files_copy_to_ellipsis(),
            icon: CopyIcon,
            onClick: () => pickRequest.request({ mode: 'copy', row }),
          },
        )
      }
      const favorite = favoriteIds.has(row._id)
      let favoriteLabel = m.tables_files_add_to_favorites()
      if (favorite) favoriteLabel = m.tables_files_remove_from_favorites()
      actions.push({
        key: 'favorite',
        label: favoriteLabel,
        icon: StarIcon,
        onClick: () =>
          favoriteRow.mutate({ slug, rowId: row._id, favorite: !favorite }),
      })
      actions.push({
        key: 'trash',
        label: m.common_move_to_trash(),
        icon: TrashIcon,
        destructive: true,
        separated: true,
        onClick: () => trashRequest.request(row),
      })
    }
    actions.push({
      key: 'details',
      label: m.tables_files_details(),
      icon: InfoIcon,
      separated: !canUpdateRow,
      onClick: () => openRow(row),
    })
    return actions
  }

  function handleDragStart(
    event: React.DragEvent<HTMLTableRowElement>,
    row: WorkspaceRowShowResponse,
  ): void {
    // Dragging a selected row takes the whole selection.
    let ids = [row._id]
    if (selection?.isSelected(row._id)) ids = selection.selectedIds
    event.dataTransfer.setData(FILES_ROW_DRAG_TYPE, ids.join(','))
    event.dataTransfer.effectAllowed = 'copyMove'
  }

  const previewRow = previewRequest.target?.item ?? null
  const renameTarget = renameRequest.target?.item ?? null
  const pickTarget = pickRequest.target?.item ?? null
  const trashTarget = trashRequest.target?.item ?? null

  if (data.length === 0) return <RowsEmpty />

  return (
    <div
      data-testid="table-files-view"
      className="min-w-0"
    >
      <Table>
        <TableHeader>
          <TableRow>
            {canUpdateRow && (
              <TableHead className="w-10">
                <RowSelectAllCheckbox ids={data.map((row) => row._id)} />
              </TableHead>
            )}
            <TableHead className="min-w-64">{m.common_name()}</TableHead>
            <TableHead className="min-w-40">
              {m.tables_files_creator()}
            </TableHead>
            <TableHead className="min-w-36">
              {m.tables_files_last_modified()}
            </TableHead>
            {extraFields.map((field) => (
              <TableHead
                key={field._id}
                className="min-w-32"
              >
                {resolveFieldLabel(field)}
              </TableHead>
            ))}
            <TableHead className="w-12">
              <span className="sr-only">{m.common_actions()}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((row, index) => {
            const actions = actionsFor(row)
            const storage = rowStorage(row, fileField)
            const kind = fileKind(storage?.mimetype)
            const KindIcon = KIND_ICON[kind]
            return (
              <ContextMenu key={row._id}>
                <ContextMenuTrigger
                  render={
                    <TableRow
                      draggable
                      data-testid={`files-row-${index}`}
                      data-state={
                        (selection?.isSelected(row._id) && 'selected') ||
                        undefined
                      }
                      className="cursor-pointer"
                      onDragStart={(event) => handleDragStart(event, row)}
                      onDoubleClick={() => openRow(row)}
                    />
                  }
                >
                  {canUpdateRow && (
                    <TableCell>
                      <RowSelectCheckbox
                        id={row._id}
                        label={selectRowLabel(table, row, index)}
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3">
                      <KindIcon
                        weight="fill"
                        className={cn('size-6 shrink-0', KIND_COLOR[kind])}
                      />
                      <Link
                        to="/tables/$slug/row/$rowId"
                        params={{ slug, rowId: row._id }}
                        data-testid="row-open-link"
                        className="line-clamp-2 min-w-0 rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {rowName(row, titleSlug, fileField)}
                      </Link>
                      {favoriteIds.has(row._id) && (
                        <StarIcon
                          weight="fill"
                          aria-label={m.tables_files_favorite()}
                          className="size-4 shrink-0 text-amber-500"
                        />
                      )}
                      {row.status === ROW_STATUS.DRAFT && (
                        <Badge variant="warning">{m.common_draft()}</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {row.creator?.name ?? '-'}
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {formatDateShort(row.updatedAt ?? row.createdAt)}
                  </TableCell>
                  {extraFields.map((field) => (
                    <TableCell key={field._id}>
                      {field.slug in row &&
                        renderFieldCell({
                          field,
                          row,
                          tableSlug: slug,
                          variant: 'list',
                        })}
                      {!(field.slug in row) && (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </TableCell>
                  ))}
                  <TableCell>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger
                        aria-label={m.common_actions()}
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="rounded-full"
                          />
                        }
                      >
                        <DotsThreeIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-56"
                      >
                        <FilesDropdownActions actions={actions} />
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-56">
                  <FilesContextActions actions={actions} />
                </ContextMenuContent>
              </ContextMenu>
            )
          })}
        </TableBody>
      </Table>

      <FilesPreviewDialog
        key={`preview-${previewRequest.target?.nonce ?? 0}`}
        handle={previewRequest.handle}
        title={(previewRow && rowName(previewRow, titleSlug, fileField)) || ''}
        storage={(previewRow && rowStorage(previewRow, fileField)) || null}
      />

      <FilesRenameDialog
        key={`rename-${renameRequest.target?.nonce ?? 0}`}
        handle={renameRequest.handle}
        name={
          (renameTarget && rowName(renameTarget, titleSlug, fileField)) || ''
        }
        isPending={renameRow.isPending}
        onValid={async (name) => {
          if (!renameTarget) return
          await renameRow.mutateAsync({
            slug,
            rowId: renameTarget._id,
            data: { [titleSlug]: name },
          })
        }}
      />

      {folderField && (
        <FilesFolderPickDialog
          key={`pick-${pickRequest.target?.nonce ?? 0}`}
          handle={pickRequest.handle}
          mode={pickTarget?.mode ?? 'move'}
          tree={folderField.category}
          isPending={moveRow.isPending || copyRow.isPending}
          onConfirm={(folderId, close) => {
            if (!pickTarget) return
            if (pickTarget.mode === 'copy') {
              copyRow.mutate(
                {
                  slug,
                  ids: [pickTarget.row._id],
                  fieldId: folderField._id,
                  addIds: [folderId],
                },
                { onSuccess: close },
              )
              return
            }
            moveRow.mutate(
              {
                slug,
                ids: [pickTarget.row._id],
                data: { [folderField.slug]: [folderId] },
              },
              { onSuccess: close },
            )
          }}
        />
      )}

      <FilesHistoryDialog
        key={`history-${historyRequest.target?.nonce ?? 0}`}
        handle={historyRequest.handle}
        slug={slug}
        target={historyRequest.target?.item ?? null}
        canUpdate={canUpdateRow}
      />

      <ConfirmDialog
        key={`trash-${trashRequest.target?.nonce ?? 0}`}
        handle={trashRequest.handle}
        isPending={trashRow.isPending}
        testId="files-trash-dialog"
        onConfirm={(close) => {
          if (!trashTarget) return
          trashRow.mutate(
            { slug, rowId: trashTarget._id },
            { onSuccess: close },
          )
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>
            {m.tables_files_trash_title({
              name:
                (trashTarget && rowName(trashTarget, titleSlug, fileField)) ||
                m.tables_files_the_item(),
            })}
          </ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.tables_files_trash_description()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>
            {m.common_move_to_trash()}
          </ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>
    </div>
  )
}

/** The system share sheet (phone), or the copied link. */
async function shareRow(title: string, url: string): Promise<void> {
  if ('share' in navigator) {
    try {
      await navigator.share({ title, url })
      return
    } catch {
      // Cancelled by the user: nothing to do.
      return
    }
  }
  await copyText(url, { title: m.tables_files_link_copied_to_share() })
}
