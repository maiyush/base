import React from 'react'

import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import { Button } from '#/components/ui/button'
import { Separator } from '#/components/ui/separator'
import { FIELD_TYPE } from '#/lib/entity'
import { onActivateKey } from '#/lib/popup-keys'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  AttachmentRow,
  AttachmentRowActions,
  AttachmentRowLink,
  AttachmentRowThumbnail,
  KanbanFieldGroupEditor,
} from './kanban-field-group-editor'
import type { useKanbanRowAttachments } from '../../-use-kanban-row-attachments'

type KanbanRowAttachmentsSectionProps = {
  readonly row: WorkspaceRowShowResponse
  readonly attachmentsField: WorkspaceFieldShowResponse
  readonly table: WorkspaceTableShowResponse
  readonly tableSlug: string
  readonly currentUserId: string
  readonly updateRow: React.ComponentProps<
    typeof KanbanFieldGroupEditor
  >['updateRow']
  readonly attachments: ReturnType<typeof useKanbanRowAttachments>
  readonly editingFieldSlug: string | null
  readonly onStartEdit: (slug: string) => void
  readonly onSubmit: () => void
  readonly renderExtraField: (
    field: WorkspaceFieldShowResponse,
  ) => React.JSX.Element
  readonly renderExtraFieldEditor: (
    field: WorkspaceFieldShowResponse,
  ) => React.JSX.Element
}

/** The card attachments: a FIELD_GROUP editor, the inline manager, or the generic field editor. */
export function KanbanRowAttachmentsSection({
  row,
  attachmentsField,
  table,
  tableSlug,
  currentUserId,
  updateRow,
  attachments,
  editingFieldSlug,
  onStartEdit,
  onSubmit,
  renderExtraField,
  renderExtraFieldEditor,
}: KanbanRowAttachmentsSectionProps): React.JSX.Element {
  const {
    attachmentItems,
    supportsInlineAttachmentManager,
    isAddingAttachments,
    setIsAddingAttachments,
    attachmentUploadFiles,
    setAttachmentUploadFiles,
    setAttachmentUploadStorages,
    setIsAttachmentUploading,
    removeAttachmentAndClose,
  } = attachments

  return (
    <section
      data-slot="kanban-attachments"
      className="mt-4 flex flex-col gap-2"
    >
      {attachmentsField.type === FIELD_TYPE.FIELD_GROUP && (
        <KanbanFieldGroupEditor
          row={row}
          field={attachmentsField}
          table={table}
          tableSlug={tableSlug}
          currentUserId={currentUserId}
          updateRow={updateRow}
        />
      )}
      {attachmentsField.type !== FIELD_TYPE.FIELD_GROUP &&
        supportsInlineAttachmentManager && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {m.views_kanban_row_dialog_attachments()}
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={() => setIsAddingAttachments(true)}
                disabled={updateRow.status === 'pending'}
              >
                {m.common_add()}
              </Button>
            </div>
            <div className="flex flex-col gap-2 rounded-md border px-3 py-2">
              {attachmentItems.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {attachmentItems.map(({ storage: attachment }) => {
                    const hasThumbnail =
                      attachment.mimetype?.includes('image') ||
                      attachment.mimetype === 'application/pdf'
                    return (
                      <AttachmentRow
                        key={attachment._id}
                        storage={attachment}
                      >
                        {hasThumbnail && <AttachmentRowThumbnail />}
                        <AttachmentRowLink />
                        <AttachmentRowActions
                          removeLabel={m.views_kanban_row_dialog_remove_attachment()}
                          isPending={updateRow.status === 'pending'}
                          onRemove={(closeConfirm) => {
                            void removeAttachmentAndClose(
                              attachment._id,
                              closeConfirm,
                            )
                          }}
                        />
                      </AttachmentRow>
                    )
                  })}
                </ul>
              )}
              {attachmentItems.length === 0 && (
                <span className="text-sm text-muted-foreground">-</span>
              )}

              {isAddingAttachments && (
                <div className="flex flex-col gap-2">
                  <Separator />
                  <FileUploadWithStorage
                    value={attachmentUploadFiles}
                    onValueChange={setAttachmentUploadFiles}
                    onStorageChange={setAttachmentUploadStorages}
                    maxFiles={10}
                    onUploadingChange={setIsAttachmentUploading}
                  />
                </div>
              )}
            </div>
          </>
        )}
      {attachmentsField.type !== FIELD_TYPE.FIELD_GROUP &&
        !supportsInlineAttachmentManager && (
          <>
            <h3 className="text-sm font-semibold">
              {m.views_kanban_row_dialog_attachments()}
            </h3>
            <div
              role="button"
              tabIndex={0}
              className="w-full text-left rounded-md border border-transparent px-2 py-1 -ml-2 hover:border-muted-foreground/30 hover:bg-muted/30 cursor-pointer"
              onClick={() => onStartEdit(attachmentsField.slug)}
              onKeyDown={onActivateKey(() =>
                onStartEdit(attachmentsField.slug),
              )}
            >
              {renderExtraField(attachmentsField)}
            </div>
            {editingFieldSlug === attachmentsField.slug && (
              <form
                data-slot="kanban-field-editor"
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  onSubmit()
                }}
              >
                {renderExtraFieldEditor(attachmentsField)}
              </form>
            )}
          </>
        )}
    </section>
  )
}
