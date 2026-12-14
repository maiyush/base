import {
  DownloadIcon,
  FileIcon,
  FileTextIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import React from 'react'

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
  AttachmentContextMenu,
  FileUploadWithStorage,
} from '#/components/common/multi-file-upload'
import { Picture } from '#/components/common/picture'
import { Button } from '#/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
} from '#/components/ui/item'
import { Separator } from '#/components/ui/separator'
import { Spinner } from '#/components/ui/spinner'
import { useRequiredContext } from '#/hooks/use-required-context'
import { cn } from '#/lib/cn'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { formatDateIn } from '#/lib/i18n'
import {
  isStorageDocument,
  isUserDocument,
  readFirst,
  readIds,
  readList,
  readSubRows,
  readText,
} from '#/lib/row-read'
import { downloadStorage } from '#/lib/storage-url'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  RowFieldGroupItem,
  RowPayload,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { GroupRowsDataTable } from '../group-rows'

/**
 * A FIELD_GROUP sub-row **in the response**. It is a `Row`, not the submit
 * `RowFieldGroupItem`: the relations come back populated (`Storage`,
 * `User`, `Row`), and the repository `RowFormFieldValueMap` already says so —
 * `FIELD_GROUP: Array<Row>`.
 */
type GroupRow = WorkspaceRowShowResponse

type KanbanFieldGroupEditorProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
  readonly table: WorkspaceTableShowResponse
  readonly tableSlug: string
  readonly currentUserId?: string
  readonly updateRow: {
    readonly mutateAsync: (params: {
      slug: string
      rowId: string
      data: RowPayload
    }) => Promise<unknown>
    readonly status: string
  }
}

/**
 * Converts a group item **from the response** into the **payload**: the relations
 * come back populated (`Storage`, `User`, `Row`) and the submit wants only the ids.
 *
 * The input and output types differ on purpose, and it is the only thing
 * this function does.
 */
function normalizeGroupRow(
  groupRow: GroupRow,
  groupFields: ReadonlyArray<WorkspaceFieldShowResponse>,
): RowFieldGroupItem {
  const normalized: RowFieldGroupItem = {}
  for (const gf of groupFields) {
    const value = groupRow[gf.slug]
    switch (gf.type) {
      case FIELD_TYPE.FILE:
      case FIELD_TYPE.USER:
      case FIELD_TYPE.USER_GROUP:
      case FIELD_TYPE.RELATIONSHIP:
      case FIELD_TYPE.DROPDOWN:
      case FIELD_TYPE.CATEGORY:
        normalized[gf.slug] = readIds(value)
        break
      default: {
        // What is left is text or date: the raw value already is the submit shape.
        normalized[gf.slug] = readText(value)
      }
    }
  }
  return normalized
}

function isAttachmentMode(
  groupFields: ReadonlyArray<WorkspaceFieldShowResponse>,
): boolean {
  const hasFile = groupFields.some((f) => f.type === FIELD_TYPE.FILE)
  const hasAuthor = groupFields.some(
    (f) => f.type === FIELD_TYPE.USER && f.slug === 'autor',
  )
  const hasData = groupFields.some(
    (f) => f.type === FIELD_TYPE.DATE && f.slug === 'data',
  )
  return hasFile && hasAuthor && hasData
}

function getStoragesFromGroupRow(
  groupRow: GroupRow,
  fileField: WorkspaceFieldShowResponse,
): Array<WorkspaceFileShowResponse> {
  return readList(groupRow[fileField.slug]).filter(isStorageDocument)
}

/** The list key: the item `_id` when it came from the server, the index when not. */
function groupRowKey(groupRow: GroupRow, index: number): string {
  if (groupRow._id) return groupRow._id
  return String(index)
}

function getAuthorFromGroupRow(
  groupRow: GroupRow,
): AdministratorUserShowResponse | null {
  // The USER field comes back as a list even when it is single.
  const candidate = readFirst(groupRow['autor'])
  if (candidate === undefined || !isUserDocument(candidate)) return null
  return candidate
}

/** "Adicionado por: Fulano às 10:00 de 01/01/2026", with whatever there is. */
function attachmentCaption(
  author: AdministratorUserShowResponse | null,
  dateStr: string | null,
): string {
  if (author && dateStr) {
    return m.views_kanban_attachment_added_by_at({
      name: author.name,
      date: dateStr,
    })
  }
  if (author) return m.views_kanban_attachment_added_by({ name: author.name })
  if (dateStr) return m.views_kanban_attachment_added_at({ date: dateStr })
  return m.views_kanban_attachment_added()
}

function formatAttachmentDate(
  dateValue: WorkspaceRowFieldValueResponse,
): string | null {
  const text = readText(dateValue)
  if (text === null) return null
  const label = formatDateIn(text, m.views_kanban_attachment_date_pattern())
  if (label === '-') return null
  return label
}

/** Attachment thumbnail: the image, or the PDF/file icon. `className` gives the size. */
export function AttachmentPreview({
  storage,
  className,
}: {
  readonly storage: WorkspaceFileShowResponse
  readonly className: string
}): React.JSX.Element {
  if (storage.mimetype?.includes('image')) {
    return (
      <Picture
        src={storage.url}
        alt={storage.originalName}
        width={36}
        height={36}
        position="fold"
        className={cn(className, 'rounded object-cover border')}
      />
    )
  }
  let Icon = FileIcon
  if (storage.mimetype === 'application/pdf') Icon = FileTextIcon
  return (
    <div
      className={cn(
        className,
        'rounded border bg-muted flex items-center justify-center',
      )}
    >
      <Icon className="size-4 text-muted-foreground" />
    </div>
  )
}

/** The clickable thumbnail (opens the file), with the attachment context menu. */
export function AttachmentThumbnail({
  storage,
}: {
  readonly storage: WorkspaceFileShowResponse
}): React.JSX.Element {
  return (
    <AttachmentContextMenu storage={storage}>
      <a
        href={storage.url}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0"
      >
        <AttachmentPreview
          storage={storage}
          className="size-9"
        />
      </a>
    </AttachmentContextMenu>
  )
}

/** Removing an attachment cannot be undone: confirms first (AlertDialog through ConfirmDialog). */
export function RemoveAttachmentButton({
  isPending,
  onConfirm,
  label = m.kit_kanban_field_group_editor_remove_file(),
}: {
  readonly isPending: boolean
  readonly onConfirm: (close: () => void) => void
  readonly label?: string
}): React.JSX.Element {
  return (
    <ConfirmDialog
      render={
        <Button
          aria-label={label}
          type="button"
          variant="ghost"
          size="icon-sm"
          className="cursor-pointer text-destructive shrink-0"
          disabled={isPending}
        >
          <TrashIcon />
        </Button>
      }
      isPending={isPending}
      onConfirm={onConfirm}
    >
      <ConfirmDialogHeader>
        <ConfirmDialogTitle>
          {m.views_kanban_field_group_editor_remove_file()}
        </ConfirmDialogTitle>
        <ConfirmDialogDescription>
          {m.views_kanban_field_group_editor_file_leaves_card_action_cannot()}
        </ConfirmDialogDescription>
      </ConfirmDialogHeader>
      <ConfirmDialogFooter>
        <ConfirmDialogCancel />
        <ConfirmDialogConfirm>{m.common_remove()}</ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}

/**
 * A card attachment row, in parts: thumbnail, the name that opens the file
 * (with the context menu and the optional caption) and the download and remove actions.
 * The FILE field attachments and the group ones (with author and date) mount the parts
 * they use.
 */
const AttachmentRowContext =
  React.createContext<WorkspaceFileShowResponse | null>(null)

function useAttachmentRowStorage(consumer: string): WorkspaceFileShowResponse {
  return useRequiredContext(AttachmentRowContext, consumer, 'AttachmentRow')
}

export function AttachmentRow({
  storage,
  children,
}: {
  readonly storage: WorkspaceFileShowResponse
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <AttachmentRowContext value={storage}>
      <Item
        data-slot="attachment-row"
        size="xs"
        className="flex-nowrap px-0"
        render={<li />}
      >
        {children}
      </Item>
    </AttachmentRowContext>
  )
}

export function AttachmentRowThumbnail(): React.JSX.Element {
  const storage = useAttachmentRowStorage('AttachmentRowThumbnail')
  return (
    <ItemMedia data-slot="attachment-row-thumbnail">
      <AttachmentThumbnail storage={storage} />
    </ItemMedia>
  )
}

/** The name that opens the file; `children` is the caption below it. */
export function AttachmentRowLink({
  className,
  children,
}: {
  readonly className?: string
  readonly children?: React.ReactNode
}): React.JSX.Element {
  const storage = useAttachmentRowStorage('AttachmentRowLink')
  return (
    <ItemContent
      data-slot="attachment-row-link"
      className="min-w-0"
    >
      <AttachmentContextMenu storage={storage}>
        <a
          href={storage.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'text-sm text-primary underline underline-offset-2 truncate',
            className,
          )}
        >
          {storage.originalName}
        </a>
      </AttachmentContextMenu>
      {children}
    </ItemContent>
  )
}

export function AttachmentRowActions({
  removeLabel,
  isPending,
  onRemove,
}: {
  readonly removeLabel?: string
  readonly isPending: boolean
  readonly onRemove: (close: () => void) => void
}): React.JSX.Element {
  const storage = useAttachmentRowStorage('AttachmentRowActions')
  return (
    <ItemActions
      data-slot="attachment-row-actions"
      className="gap-1"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={m.views_kanban_field_group_editor_download({
          originalName: storage.originalName,
        })}
        title={m.common_download()}
        className="cursor-pointer text-muted-foreground hover:text-primary"
        onClick={() => void downloadStorage(storage)}
      >
        <DownloadIcon />
      </Button>
      <RemoveAttachmentButton
        label={removeLabel}
        isPending={isPending}
        onConfirm={onRemove}
      />
    </ItemActions>
  )
}

export function KanbanFieldGroupEditor({
  row,
  field,
  table,
  tableSlug,
  currentUserId,
  updateRow,
}: KanbanFieldGroupEditorProps): React.JSX.Element {
  const [isAdding, setIsAdding] = React.useState(false)
  const [newItem, setNewItem] = React.useState<RowFieldGroupItem>({})
  const [uploadFiles, setUploadFiles] = React.useState<Array<File>>([])
  const [uploadStorages, setUploadStorages] = React.useState<
    Array<WorkspaceFileShowResponse>
  >([])
  const [isUploading, setIsUploading] = React.useState(false)

  const groupSlug = field.group?.slug
  const group: WorkspaceTableGroupResponse | undefined = table.groups.find(
    (g) => g.slug === groupSlug,
  )

  const groupFields =
    group?.fields.filter(
      (f) => f.type !== FIELD_TYPE.FIELD_GROUP && !f.trashed && !f.native,
    ) ?? []

  // Dynamic group data: items are sub-rows (objects) of the FIELD_GROUP.
  // A populated relation on the same slug is not a group sub-row.
  const groupData: Array<GroupRow> = readSubRows(row[field.slug])

  const isSaving = updateRow.status === 'pending'
  const attachmentMode = isAttachmentMode(groupFields)

  const handleDelete = async (index: number): Promise<void> => {
    const remaining = groupData.filter((_, i) => i !== index)
    const normalized = remaining.map((item) =>
      normalizeGroupRow(item, groupFields),
    )
    await updateRow.mutateAsync({
      slug: tableSlug,
      rowId: row._id,
      data: { [field.slug]: normalized },
    })
  }

  // The dialog only closes when the removal succeeded.
  async function deleteAndClose(
    index: number,
    close: () => void,
  ): Promise<void> {
    await handleDelete(index)
    close()
  }

  const confirmDelete =
    (index: number) =>
    (close: () => void): void => {
      void deleteAndClose(index, close)
    }

  const handleAddCancel = (): void => {
    setIsAdding(false)
    setNewItem({})
    setUploadFiles([])
    setUploadStorages([])
    setIsUploading(false)
  }

  const handleAddSave = async (): Promise<void> => {
    if (isSaving) return

    const itemPayload: RowFieldGroupItem = {}

    for (const gf of groupFields) {
      const isAuthor =
        attachmentMode && gf.type === FIELD_TYPE.USER && gf.slug === 'autor'
      const isDate =
        attachmentMode && gf.type === FIELD_TYPE.DATE && gf.slug === 'data'
      if (gf.type === FIELD_TYPE.FILE) {
        itemPayload[gf.slug] = uploadStorages.map((s) => s._id)
      } else if (isAuthor) {
        if (currentUserId) {
          itemPayload[gf.slug] = readIds(currentUserId)
        } else {
          itemPayload[gf.slug] = []
        }
      } else if (isDate) {
        itemPayload[gf.slug] = new Date().toISOString()
      } else {
        itemPayload[gf.slug] = newItem[gf.slug] ?? null
      }
    }

    const normalizedExisting = groupData.map((item) =>
      normalizeGroupRow(item, groupFields),
    )

    await updateRow.mutateAsync({
      slug: tableSlug,
      rowId: row._id,
      data: { [field.slug]: [...normalizedExisting, itemPayload] },
    })
    handleAddCancel()
  }

  if (!groupSlug || !group) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  const fileFields = groupFields.filter((gf) => gf.type === FIELD_TYPE.FILE)

  if (attachmentMode) {
    const fileField = fileFields[0]

    return (
      <div
        data-slot="kanban-field-group-editor"
        data-testid="kanban-field-group-editor"
        className="flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            {resolveFieldLabel(field, 'detail')}
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => setIsAdding(true)}
            disabled={isSaving || isAdding}
          >
            <PlusIcon data-icon="inline-start" />
            {m.common_add()}
          </Button>
        </div>

        <div className="flex flex-col gap-2 rounded-md border px-3 py-2">
          {groupData.length > 0 && (
            <ul className="flex flex-col gap-2">
              {groupData.map((groupRow, index) => {
                let storages: ReturnType<typeof getStoragesFromGroupRow> = []
                if (fileField) {
                  storages = getStoragesFromGroupRow(groupRow, fileField)
                }
                const author = getAuthorFromGroupRow(groupRow)
                const dateStr = formatAttachmentDate(groupRow['data'])

                if (storages.length === 0) {
                  return (
                    <li
                      key={groupRowKey(groupRow, index)}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="text-sm text-muted-foreground">
                        {m.views_kanban_field_group_editor_file_removed()}
                      </span>
                      <RemoveAttachmentButton
                        isPending={isSaving}
                        onConfirm={confirmDelete(index)}
                      />
                    </li>
                  )
                }

                return storages.map((storage) => (
                  <AttachmentRow
                    key={storage._id}
                    storage={storage}
                  >
                    <AttachmentRowThumbnail />
                    <AttachmentRowLink className="block">
                      {(author || dateStr) && (
                        <ItemDescription className="truncate">
                          {attachmentCaption(author, dateStr)}
                        </ItemDescription>
                      )}
                    </AttachmentRowLink>
                    <AttachmentRowActions
                      isPending={isSaving}
                      onRemove={confirmDelete(index)}
                    />
                  </AttachmentRow>
                ))
              })}
            </ul>
          )}
          {groupData.length === 0 && (
            <span className="text-sm text-muted-foreground">-</span>
          )}

          {isAdding && (
            <div className="flex flex-col gap-2">
              <Separator />
              <FileUploadWithStorage
                value={uploadFiles}
                onValueChange={setUploadFiles}
                onStorageChange={setUploadStorages}
                maxFiles={10}
                onUploadingChange={setIsUploading}
                compact
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="cursor-pointer"
                  onClick={handleAddCancel}
                  disabled={isSaving}
                >
                  {m.common_cancel()}
                </Button>
                <Button
                  type="button"
                  className="cursor-pointer"
                  onClick={detached(handleAddSave)}
                  disabled={
                    isSaving || isUploading || uploadStorages.length === 0
                  }
                >
                  {isSaving && <Spinner data-icon="inline-start" />}
                  {m.common_add()}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  // The generic mode delegates to the group items table (group-rows endpoints),
  // which renders the right selectors (relationship, dropdown, etc.).
  return (
    <GroupRowsDataTable
      tableSlug={tableSlug}
      rowId={row._id}
      field={field}
      table={table}
    />
  )
}
