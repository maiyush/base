import React from 'react'

import { FIELD_TYPE } from '#/lib/entity'
import type { FieldMap } from '#/lib/kanban-helpers'
import {
  isStorageDocument,
  readField,
  readIds,
  readItems,
  toGroupItem,
} from '#/lib/row-read'
import type {
  RowFieldGroupItem,
  RowPayload,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type KanbanRowAttachments = {
  readonly attachmentItems: Array<{ storage: WorkspaceFileShowResponse }>
  readonly supportsInlineAttachmentManager: boolean
  readonly isAddingAttachments: boolean
  readonly setIsAddingAttachments: (value: boolean) => void
  readonly attachmentUploadFiles: Array<File>
  readonly setAttachmentUploadFiles: (files: Array<File>) => void
  readonly attachmentUploadStorages: Array<WorkspaceFileShowResponse>
  readonly setAttachmentUploadStorages: (
    storages: Array<WorkspaceFileShowResponse>,
  ) => void
  readonly isAttachmentUploading: boolean
  readonly setIsAttachmentUploading: (value: boolean) => void
  readonly handleAttachmentAddCancel: () => void
  readonly removeAttachmentAndClose: (
    storageId: string,
    closeConfirm: () => void,
  ) => Promise<void>
}

/**
 * The kanban card attachments: the list read from the row (FILE field or group with a
 * FILE field), the upload in progress and the save it fires when it ends.
 * Every PUT goes through the dialog `saveRow`.
 */
export function useKanbanRowAttachments(
  row: WorkspaceRowShowResponse,
  field: FieldMap['attachments'],
  saveRow: (data: RowPayload) => Promise<WorkspaceRowShowResponse>,
): KanbanRowAttachments {
  const [isAddingAttachments, setIsAddingAttachments] = React.useState(false)
  const [attachmentUploadFiles, setAttachmentUploadFiles] = React.useState<
    Array<File>
  >([])
  const [attachmentUploadStorages, setAttachmentUploadStorages] =
    React.useState<Array<WorkspaceFileShowResponse>>([])
  const [isAttachmentUploading, setIsAttachmentUploading] =
    React.useState(false)

  let attachmentStorages: Array<WorkspaceFileShowResponse> = []
  if (field?.type === FIELD_TYPE.FILE) {
    attachmentStorages = readField(row, field)
  }

  let attachmentGroupRows: Array<WorkspaceRowShowResponse> = []
  if (field?.type === FIELD_TYPE.FIELD_GROUP) {
    attachmentGroupRows = readField(row, field)
  }

  let attachmentGroupFileFieldSlug: string | undefined
  if (field?.type === FIELD_TYPE.FIELD_GROUP) {
    attachmentGroupFileFieldSlug = (field.group?.fields ?? []).find(
      (groupField: WorkspaceFieldShowResponse) =>
        groupField.type === FIELD_TYPE.FILE,
    )?.slug
  }

  let attachmentItems: Array<{ storage: WorkspaceFileShowResponse }> = []
  if (field?.type === FIELD_TYPE.FILE) {
    attachmentItems = attachmentStorages.map((storage) => ({ storage }))
  } else if (
    field?.type === FIELD_TYPE.FIELD_GROUP &&
    attachmentGroupFileFieldSlug
  ) {
    const fileSlug = attachmentGroupFileFieldSlug
    attachmentItems = attachmentGroupRows.flatMap((subRow) => {
      return readItems(subRow[fileSlug])
        .filter(isStorageDocument)
        .map((storage) => ({ storage }))
    })
  }
  const supportsInlineAttachmentManager =
    field?.type === FIELD_TYPE.FILE ||
    (field?.type === FIELD_TYPE.FIELD_GROUP &&
      Boolean(attachmentGroupFileFieldSlug))

  /**
   * The group attachment items flattened for resending, only with the files
   * `keep` accepts; an item left without a file leaves the list.
   */
  const keptAttachmentGroups = (
    fileSlug: string,
    keep: (storageId: string) => boolean,
  ): Array<RowFieldGroupItem> =>
    attachmentGroupRows
      .map((groupRow): RowFieldGroupItem | null => {
        const currentIds = readIds(groupRow[fileSlug]).filter(keep)
        if (currentIds.length === 0) return null
        return { ...toGroupItem(groupRow), [fileSlug]: currentIds }
      })
      .filter((groupRow): groupRow is RowFieldGroupItem => groupRow !== null)

  const handleAttachmentDelete = async (storageId: string): Promise<void> => {
    if (!field) {
      return
    }
    if (field.type === FIELD_TYPE.FILE) {
      const nextAttachmentIds = attachmentStorages
        .filter((storage) => storage._id !== storageId)
        .map((storage) => storage._id)
      await saveRow({
        [field.slug]: nextAttachmentIds,
      })
      return
    }
    if (field.type === FIELD_TYPE.FIELD_GROUP && attachmentGroupFileFieldSlug) {
      const nextAttachmentGroups = keptAttachmentGroups(
        attachmentGroupFileFieldSlug,
        (id) => id !== storageId,
      )
      await saveRow({
        [field.slug]: nextAttachmentGroups,
      })
    }
  }

  const handleAttachmentAddCancel = (): void => {
    setIsAddingAttachments(false)
    setAttachmentUploadFiles([])
    setAttachmentUploadStorages([])
    setIsAttachmentUploading(false)
  }

  const handleAttachmentAddSave = async (): Promise<void> => {
    if (!field) {
      return
    }
    // No `updateRow.status` guard: without an Adicionar button, rejecting here because
    // another PUT (task toggle, comment) is in flight would silently lose the
    // attachment. The backend already accepts concurrent partial PUTs.
    if (attachmentUploadStorages.length === 0) return
    if (field.type === FIELD_TYPE.FILE) {
      const nextAttachmentIds = Array.from(
        new Set([
          ...attachmentStorages.map((storage) => storage._id),
          ...attachmentUploadStorages.map((storage) => storage._id),
        ]),
      )
      await saveRow({
        [field.slug]: nextAttachmentIds,
      })
      handleAttachmentAddCancel()
      return
    }
    if (field.type === FIELD_TYPE.FIELD_GROUP && attachmentGroupFileFieldSlug) {
      const nextAttachmentGroups = [
        ...keptAttachmentGroups(attachmentGroupFileFieldSlug, () => true),
        {
          [attachmentGroupFileFieldSlug]: attachmentUploadStorages.map(
            (storage) => storage._id,
          ),
        },
      ]
      await saveRow({
        [field.slug]: nextAttachmentGroups,
      })
      handleAttachmentAddCancel()
      return
    }

    handleAttachmentAddCancel()
  }

  // An attachment has no "click outside": the commit is the end of the upload.
  // `FileUploadWithStorage` uploads the files in series and only releases
  // `isAttachmentUploading` in the `finally` after the whole batch, so here it
  // runs once per batch, with every storage present.
  // `handleAttachmentAddSave` is recreated on every render: as an effect event it
  // reads the current state without making the effect run (and save) on every render.
  const saveAttachments = React.useEffectEvent((): void => {
    void handleAttachmentAddSave()
  })

  React.useEffect((): void => {
    if (!isAddingAttachments) return
    if (isAttachmentUploading) return
    if (attachmentUploadStorages.length === 0) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the save awaits the PUT before it clears state; the only synchronous clear is a group with no FILE field, which never opens the uploader
    saveAttachments()
  }, [isAddingAttachments, isAttachmentUploading, attachmentUploadStorages])

  async function removeAttachmentAndClose(
    storageId: string,
    closeConfirm: () => void,
  ): Promise<void> {
    await handleAttachmentDelete(storageId)
    closeConfirm()
  }

  return {
    attachmentItems,
    supportsInlineAttachmentManager,
    isAddingAttachments,
    setIsAddingAttachments,
    attachmentUploadFiles,
    setAttachmentUploadFiles,
    attachmentUploadStorages,
    setAttachmentUploadStorages,
    isAttachmentUploading,
    setIsAttachmentUploading,
    handleAttachmentAddCancel,
    removeAttachmentAndClose,
  }
}
