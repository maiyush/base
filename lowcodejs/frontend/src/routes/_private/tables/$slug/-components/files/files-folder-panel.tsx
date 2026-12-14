import {
  ClipboardTextIcon,
  CopyIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  FolderSimpleDashedIcon,
  HardDrivesIcon,
  InfoIcon,
  LockKeyIcon,
  PencilSimpleIcon,
  PlusIcon,
  ScissorsIcon,
  ShareNetworkIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { getRouteApi, useNavigate } from '@tanstack/react-router'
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
import { Button } from '#/components/ui/button'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldCategoryCopyMutation,
  useFieldCategoryCreateMutation,
  useFieldCategoryDeleteMutation,
  useFieldCategoryEditMutation,
  useFieldCategoryPermissionsMutation,
} from '#/integrations/tanstack-query/mutations/field'
import { useTableRowBulkCategoryMutation } from '#/integrations/tanstack-query/mutations/row'
import { cn } from '#/lib/cn'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { handleApiError } from '#/lib/handle-api-error'
import { search as toSearch } from '#/lib/list-search'
import { writeFeedback } from '#/lib/mutation-feedback'
import { copyText, shareUrl } from '#/lib/share'
import { m } from '#/paraglide/messages.js'
import { CATEGORY_FILTER, CategoryTree } from '@lowcodejs/shared'
import type {
  Category,
  RowRawFilters,
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  FilesFolderCreateDialog,
  FilesFolderDetailsDialog,
} from './files-folder-dialogs'
import type {
  FilesFolderDetails,
  FilesFolderNameValues,
} from './files-folder-dialogs'
import { FilesFolderPermissionsDialog } from './files-folder-permissions-dialog'
import { FilesFolderTree } from './files-folder-tree'
import type { FolderDropZone, FolderPlace } from './files-folder-tree'
import {
  filesFields,
  filterKeysOf,
  findFolder,
  isInsideFolder,
  isSearchingFiles,
  selectedFolder,
  subfoldersKey,
} from './files-layout'
import type { FilesMenuAction } from './files-menu'

const route = getRouteApi('/_private/tables/$slug/')

/** The folder cut or copied, waiting for "Colar". */
type FolderClipboard = {
  readonly mode: 'cut' | 'copy'
  readonly id: string
  readonly label: string
}

const CLIPBOARD_HINT = {
  cut: (label: string): string => m.tables_files_clipboard_cut({ label }),
  copy: (label: string): string => m.tables_files_clipboard_copy({ label }),
} satisfies Record<FolderClipboard['mode'], (label: string) => string>

type FilesFolderPanelProps = {
  readonly table: WorkspaceTableShowResponse
}

/**
 * The "Pastas" tab of the Documents layout sidebar: the tree of the folders
 * field (a CATEGORY), with the management menu of each folder, the drag of a
 * folder (change place) and of an item (associate), and the native
 * "Sem classificação" entry. The open folder lives in the URL, like the other
 * filters: the listing pages on the server and the folder link opens the
 * same folder.
 */
export function FilesFolderPanel({
  table,
}: FilesFolderPanelProps): React.JSX.Element {
  const { folderField } = filesFields(table)

  if (!folderField) {
    return (
      <p className="px-4 py-3 text-sm text-muted-foreground">
        {m.tables_files_no_folder_field()}
      </p>
    )
  }

  return (
    <FilesFolderPanelContent
      table={table}
      folderField={folderField}
    />
  )
}

function FilesFolderPanelContent({
  table,
  folderField,
}: {
  readonly table: WorkspaceTableShowResponse
  readonly folderField: WorkspaceFieldShowResponse
}): React.JSX.Element {
  const { slug } = route.useParams()
  const searchParams = route.useSearch()
  const navigate = useNavigate()
  const permission = useTablePermission(table)
  const canManage = permission.can('UPDATE_FIELD') && !folderField.locked
  const canMoveRows = permission.can('UPDATE_ROW')
  // Folder permission is table permission: it asks the same UPDATE_TABLE.
  const canManagePermissions = permission.can('UPDATE_TABLE')

  const tree: ReadonlyArray<Category> = folderField.category
  const folderSlug = folderField.slug
  // A search or a filter spans every folder: none is marked as open.
  const searching = isSearchingFiles(table, searchParams)
  let selectedId = selectedFolder(searchParams, folderSlug)
  if (searching) selectedId = null
  const favoritesOpen = searchParams.favorites === true

  const [openMap, setOpenMap] = React.useState<Record<string, boolean>>({})
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [clipboard, setClipboard] = React.useState<FolderClipboard | null>(null)

  const createRequest = useRequestedTarget<string | null, DialogHandle>(
    createDialogHandle,
  )
  const createParentId = createRequest.target?.item ?? null
  const deleteRequest = useRequestedTarget<Category, ConfirmHandle>(
    createConfirmHandle,
  )
  const deleteTarget = deleteRequest.target?.item ?? null
  const detailsRequest = useRequestedTarget<FilesFolderDetails, DialogHandle>(
    createDialogHandle,
  )
  const permissionsRequest = useRequestedTarget<Category, DialogHandle>(
    createDialogHandle,
  )

  const detailKey = queryKeys.tables.detail(slug)
  const createFolder = useFieldCategoryCreateMutation(
    writeFeedback(
      detailKey,
      () => [
        m.tables_files_folder_created(),
        m.tables_files_folder_created_description(),
      ],
      m.tables_files_error_creating_folder(),
    ),
  )
  const editFolder = useFieldCategoryEditMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['table', slug]])
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_updating_folder() })
    },
  })
  const copyFolder = useFieldCategoryCopyMutation(
    writeFeedback(
      detailKey,
      () => [
        m.tables_files_folder_pasted(),
        m.tables_files_folder_pasted_description(),
      ],
      m.tables_files_error_pasting_folder(),
    ),
  )
  // Deleting takes the folder off the items: the listing is read again too.
  const deleteFolder = useFieldCategoryDeleteMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [
        ['table', slug],
        ['rows', slug],
      ])
      toast.success(m.tables_files_folder_deleted(), {
        description: m.tables_files_folder_deleted_description(),
      })
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_deleting_folder() })
    },
  })
  // The permissions change what each one sees: the listing is read again too.
  const folderPermissions = useFieldCategoryPermissionsMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [
        ['table', slug],
        ['rows', slug],
      ])
      toast.success(m.tables_files_permissions_saved())
    },
    onError(error) {
      handleApiError(error, {
        context: m.tables_files_error_saving_permissions(),
      })
    },
  })
  const moveRows = useTableRowBulkCategoryMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['rows', slug]])
      if (result.errors) {
        toast.warning(m.tables_files_some_items_not_moved(), {
          description: m.tables_files_items_updated_count({
            count: result.modified,
          }),
        })
        return
      }
      toast.success(m.tables_files_items_updated(), {
        description: m.tables_files_items_in_folder_count({
          count: result.modified,
        }),
      })
    },
    onError(error) {
      handleApiError(error, { context: m.tables_files_error_moving_items() })
    },
  })

  // The open folder shows the path down to it: its ancestors start open,
  // until the person toggles them.
  const selectedAncestors = React.useMemo(() => {
    const ancestors = new Set<string>()
    if (!selectedId || selectedId === CATEGORY_FILTER.NONE) return ancestors
    for (const node of CategoryTree.flatten(tree, (entry) => [entry])) {
      if (node.id !== selectedId && isInsideFolder(tree, node.id, selectedId))
        ancestors.add(node.id)
    }
    return ancestors
  }, [selectedId, tree])

  function isFolderOpen(id: string): boolean {
    return openMap[id] ?? selectedAncestors.has(id)
  }

  /** Going to a folder leaves the search: it drops the filters of the "Filtros" tab. */
  function leaveSearch(next: RowRawFilters): void {
    for (const key of filterKeysOf(next, folderSlug)) delete next[key]
  }

  function open(folderId: string | null): void {
    void navigate({
      to: '.',
      search: (previous: RowRawFilters) => {
        const next: RowRawFilters = { ...previous, page: 1 }
        leaveSearch(next)
        delete next[folderSlug]
        delete next[subfoldersKey(folderSlug)]
        delete next.favorites
        if (folderId === CATEGORY_FILTER.NONE)
          next[folderSlug] = CATEGORY_FILTER.NONE
        if (folderId && folderId !== CATEGORY_FILTER.NONE) {
          next[folderSlug] = folderId
          next[subfoldersKey(folderSlug)] = CATEGORY_FILTER.SUBFOLDERS
        }
        return next
      },
    })
  }

  /** The virtual "Favoritos" folder: the items the reader marked. */
  function openFavorites(): void {
    void navigate({
      to: '.',
      search: (previous: RowRawFilters) => {
        const next: RowRawFilters = { ...previous, page: 1, favorites: true }
        leaveSearch(next)
        delete next[folderSlug]
        delete next[subfoldersKey(folderSlug)]
        return next
      },
    })
  }

  function folderLink(folderId: string): string {
    return shareUrl(
      `/tables/${slug}${toSearch({
        [folderSlug]: folderId,
        [subfoldersKey(folderSlug)]: CATEGORY_FILTER.SUBFOLDERS,
      })}`,
    )
  }

  async function handleCreate(values: FilesFolderNameValues): Promise<void> {
    await createFolder.mutateAsync({
      slug,
      fieldId: folderField._id,
      label: values.label.trim(),
      parentId: createParentId,
    })
  }

  function handleRename(id: string, label: string): void {
    setEditingId(null)
    editFolder.mutate({ slug, fieldId: folderField._id, categoryId: id, label })
  }

  /** Paste into `parentId` (`null`, the root) what is on the clipboard. */
  function paste(parentId: string | null): void {
    if (!clipboard) return
    if (clipboard.mode === 'copy') {
      copyFolder.mutate({
        slug,
        fieldId: folderField._id,
        categoryId: clipboard.id,
        parentId,
      })
      return
    }
    editFolder.mutate(
      { slug, fieldId: folderField._id, categoryId: clipboard.id, parentId },
      { onSuccess: () => setClipboard(null) },
    )
  }

  /** A cut folder pastes only outside itself and its subfolders. */
  function canPasteInto(parentId: string | null): boolean {
    if (!clipboard) return false
    if (clipboard.mode === 'copy' || parentId === null) return true
    return !isInsideFolder(tree, clipboard.id, parentId)
  }

  function handleDropFolder(
    sourceId: string,
    target: FolderPlace,
    zone: FolderDropZone,
  ): void {
    if (!canManage) return
    if (zone === 'inside') {
      if (isInsideFolder(tree, sourceId, target.node.id)) return
      editFolder.mutate({
        slug,
        fieldId: folderField._id,
        categoryId: sourceId,
        parentId: target.node.id,
      })
      return
    }
    if (target.parentId && isInsideFolder(tree, sourceId, target.parentId))
      return

    // The API takes the folder out before inserting: coming from before, in
    // the same parent, the target index steps back one.
    const siblings = CategoryTree.children(tree, target.parentId)
    const from = siblings.findIndex((node) => node.id === sourceId)
    let index = target.index
    if (zone === 'after') index += 1
    if (from !== -1 && from < index) index -= 1

    editFolder.mutate({
      slug,
      fieldId: folderField._id,
      categoryId: sourceId,
      parentId: target.parentId,
      index,
    })
  }

  function handleDropRows(
    ids: ReadonlyArray<string>,
    folderId: string,
    move: boolean,
  ): void {
    if (!canMoveRows || ids.length === 0) return
    // Shift moves out of the open folder; without it the item gets one more folder.
    let removeIds: Array<string> = []
    if (move && selectedId && selectedId !== CATEGORY_FILTER.NONE) {
      removeIds = [selectedId]
    }
    moveRows.mutate({
      slug,
      ids: [...ids],
      fieldId: folderField._id,
      addIds: [folderId],
      removeIds,
    })
  }

  function actionsFor(place: FolderPlace): ReadonlyArray<FilesMenuAction> {
    const { node } = place
    const actions: Array<FilesMenuAction> = [
      {
        key: 'open',
        label: m.tables_files_open_folder(),
        icon: FolderOpenIcon,
        onClick: () => open(node.id),
      },
      {
        key: 'share',
        label: m.common_share(),
        icon: ShareNetworkIcon,
        onClick: () =>
          void copyText(folderLink(node.id), {
            title: m.tables_files_folder_link_copied(),
          }),
      },
    ]
    if (canManage) {
      actions.push(
        {
          key: 'new-subfolder',
          label: m.tables_files_new_subfolder(),
          icon: FolderPlusIcon,
          onClick: () => createRequest.request(node.id),
          separated: true,
        },
        {
          key: 'rename',
          label: m.tables_files_rename_folder(),
          icon: PencilSimpleIcon,
          onClick: () => setEditingId(node.id),
        },
        {
          key: 'cut',
          label: m.tables_files_cut(),
          icon: ScissorsIcon,
          onClick: () =>
            setClipboard({ mode: 'cut', id: node.id, label: node.label }),
        },
        {
          key: 'copy',
          label: m.tables_files_copy(),
          icon: CopyIcon,
          onClick: () =>
            setClipboard({ mode: 'copy', id: node.id, label: node.label }),
        },
        {
          key: 'paste',
          label: m.tables_files_paste_here(),
          icon: ClipboardTextIcon,
          disabled: !canPasteInto(node.id),
          onClick: () => paste(node.id),
        },
        {
          key: 'delete',
          label: m.tables_files_delete_folder(),
          icon: TrashIcon,
          destructive: true,
          onClick: () => deleteRequest.request(node),
        },
      )
    }
    if (canManagePermissions) {
      actions.push({
        key: 'permissions',
        label: m.tables_files_manage_permissions(),
        icon: LockKeyIcon,
        separated: true,
        onClick: () => permissionsRequest.request(node),
      })
    }
    actions.push({
      key: 'details',
      label: m.tables_files_folder_details(),
      icon: InfoIcon,
      separated: true,
      onClick: () =>
        detailsRequest.request({
          label: node.label,
          path: CategoryTree.path(tree, (entry) => entry.id === node.id) ?? [],
          subfolders: CategoryTree.ids([node]).length - 1,
        }),
    })
    return actions
  }

  let createParentLabel: string | null = null
  if (createParentId)
    createParentLabel = findFolder(tree, createParentId)?.label ?? null

  let deleteTitle = m.tables_files_delete_folder_title()
  if (deleteTarget)
    deleteTitle = m.tables_files_delete_folder_named_title({
      label: deleteTarget.label,
    })

  return (
    <div
      data-testid="files-folder-panel"
      className="flex flex-col gap-2 px-2 py-3"
    >
      {canManage && (
        <div className="flex items-center gap-2 px-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="files-new-folder-btn"
            onClick={() => createRequest.request(null)}
          >
            <PlusIcon data-icon="inline-start" />
            {m.tables_files_new_folder()}
          </Button>
          {clipboard && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canPasteInto(null)}
              onClick={() => paste(null)}
            >
              <ClipboardTextIcon data-icon="inline-start" />
              {m.tables_files_paste_at_root()}
            </Button>
          )}
        </div>
      )}

      {clipboard && (
        <p className="px-2 text-xs text-muted-foreground">
          {CLIPBOARD_HINT[clipboard.mode](clipboard.label)}
        </p>
      )}

      <FolderShortcut
        label={m.tables_files_all_files()}
        icon={HardDrivesIcon}
        selected={selectedId === null && !favoritesOpen}
        onClick={() => open(null)}
        testId="files-folder-all"
      />

      <FolderShortcut
        label={m.tables_files_favorites()}
        icon={StarIcon}
        selected={favoritesOpen}
        onClick={openFavorites}
        testId="files-folder-favorites"
      />

      <FilesFolderTree
        nodes={tree}
        value={{
          selectedId,
          onSelect: open,
          isOpen: isFolderOpen,
          onToggle: (id) =>
            setOpenMap((previous) => ({
              ...previous,
              [id]: !isFolderOpen(id),
            })),
          canManage,
          editingId,
          onRename: handleRename,
          onCancelRename: () => setEditingId(null),
          actionsFor,
          onDropFolder: handleDropFolder,
          onDropRows: handleDropRows,
          cutId: (clipboard?.mode === 'cut' && clipboard.id) || null,
        }}
      />

      <FolderShortcut
        label={m.tables_files_unclassified()}
        icon={FolderSimpleDashedIcon}
        selected={selectedId === CATEGORY_FILTER.NONE}
        onClick={() => open(CATEGORY_FILTER.NONE)}
        testId="files-folder-none"
      />

      <FilesFolderCreateDialog
        key={`create-${createRequest.target?.nonce ?? 0}`}
        handle={createRequest.handle}
        parentLabel={createParentLabel}
        isPending={createFolder.isPending}
        onValid={handleCreate}
      />

      <FilesFolderDetailsDialog
        key={`details-${detailsRequest.target?.nonce ?? 0}`}
        handle={detailsRequest.handle}
        details={detailsRequest.target?.item ?? null}
      />

      <FilesFolderPermissionsDialog
        key={`permissions-${permissionsRequest.target?.nonce ?? 0}`}
        handle={permissionsRequest.handle}
        folder={permissionsRequest.target?.item ?? null}
        isPending={folderPermissions.isPending}
        onSave={(permissions, close) => {
          const target = permissionsRequest.target?.item
          if (!target) return
          folderPermissions.mutate(
            {
              slug,
              fieldId: folderField._id,
              categoryId: target.id,
              permissions,
            },
            { onSuccess: close },
          )
        }}
      />

      <ConfirmDialog
        key={`delete-${deleteRequest.target?.nonce ?? 0}`}
        handle={deleteRequest.handle}
        isPending={deleteFolder.isPending}
        testId="files-delete-folder-dialog"
        onConfirm={(close) => {
          if (!deleteTarget) return
          if (selectedId && isInsideFolder(tree, deleteTarget.id, selectedId))
            open(null)
          deleteFolder.mutate(
            {
              slug,
              fieldId: folderField._id,
              categoryId: deleteTarget.id,
            },
            { onSuccess: close },
          )
        }}
      >
        <ConfirmDialogHeader>
          <ConfirmDialogTitle>{deleteTitle}</ConfirmDialogTitle>
          <ConfirmDialogDescription>
            {m.tables_files_delete_folder_description()}
          </ConfirmDialogDescription>
        </ConfirmDialogHeader>
        <ConfirmDialogFooter>
          <ConfirmDialogCancel />
          <ConfirmDialogConfirm>{m.common_delete()}</ConfirmDialogConfirm>
        </ConfirmDialogFooter>
      </ConfirmDialog>
    </div>
  )
}

function FolderShortcut({
  label,
  icon: Icon,
  selected,
  onClick,
  testId,
}: {
  readonly label: string
  readonly icon: React.ComponentType<{ className?: string }>
  readonly selected: boolean
  readonly onClick: () => void
  readonly testId: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-current={selected || undefined}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
        selected && 'bg-muted font-medium',
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{label}</span>
    </button>
  )
}
