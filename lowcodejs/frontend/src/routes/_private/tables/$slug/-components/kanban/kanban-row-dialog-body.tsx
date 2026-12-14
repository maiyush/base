import { useQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import { renderRowFormField } from '#/components/common/dynamic-field/render-row-form-field'
import { Button } from '#/components/ui/button'
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { useSession } from '#/hooks/use-session'
import { useTablePermission } from '#/hooks/use-table-permission'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  useRowUpdateTrashMutation,
  useTableRowCreateMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { detached, settle } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import {
  ORDER_FIELD_SLUG,
  TEMPLATE_FIELD_SLUGS,
  buildPayloadFromRow,
  getMembersFromRow,
  getProgressValue,
  getTitleValue,
} from '#/lib/kanban-helpers'
import { sortFieldsFor } from '#/lib/layout-pickers'
import { populatedRef, refId } from '#/lib/populated-ref'
import { readField, readRefId, readText, toGroupItems } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  RowFieldGroupItem,
  RowPayload,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { useKanbanRowAttachments } from '../../-use-kanban-row-attachments'
import { GroupRowsDataTable } from '../group-rows'
import { KanbanFieldGroupEditor } from './kanban-field-group-editor'
import { KanbanRowAttachmentsSection } from './kanban-row-attachments-section'
import { KanbanRowCommentsSection } from './kanban-row-comments'
import { KanbanRowDescriptionSection } from './kanban-row-description'
import type { KanbanRowDialogBodyProps } from './kanban-row-dialog-types'
import { KanbanRowExtraFieldsSection } from './kanban-row-extra-fields'
import { KanbanRowQuickActions } from './kanban-row-quick-actions'
import { KanbanRowQuickSummary } from './kanban-row-quick-summary'
import { KanbanRowSidebar } from './kanban-row-sidebar'
import { KanbanRowTasksSection } from './kanban-row-tasks'
import { useCardMentionSearch } from './use-card-mention-search'
import { useKanbanRowComments } from './use-kanban-row-comments'
import { useKanbanRowEditing } from './use-kanban-row-editing'
import { useKanbanRowOutsideClick } from './use-kanban-row-outside-click'
import { useKanbanRowTasks } from './use-kanban-row-tasks'
import { renderFieldCell } from '../table-cells/field-cell-renderers'

export function KanbanRowDialogBody({
  row,
  onRowUpdated,
  onRowDuplicated,
  onRowDeleted,
  tableSlug,
  table,
  fields,
  initialEditTarget,
}: KanbanRowDialogBodyProps): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const auth = useSession().user
  const { data: profile } = useQuery(profileQueryOptions())
  const permission = useTablePermission(table)
  const currentUserId = auth?._id ?? ''
  const mentionSearch = useCardMentionSearch(tableSlug, row._id)
  const mentionsConfig = {
    enabled: true,
    resolvePage: mentionSearch.resolvePage,
  }

  const descriptionField = fields.description
  // `sortFieldsFor` is what makes the Gerenciar campos "details" tab apply
  // here: without it the card drew in the raw `table.fields` order, which is the
  // creation one, and dragging the fields there changed nothing on this screen.
  const allExtraFields = sortFieldsFor(
    table,
    'detail',
    table.fields.filter(
      (field) =>
        !field.trashed &&
        !field.native &&
        !TEMPLATE_FIELD_SLUGS.has(field.slug) &&
        field.slug !== fields.attachments?.slug &&
        field.slug !== ORDER_FIELD_SLUG,
    ),
  )
  const extraFields = allExtraFields.filter(
    (field) => field.type !== FIELD_TYPE.FIELD_GROUP,
  )
  const extraFieldGroups = allExtraFields.filter(
    (field) => field.type === FIELD_TYPE.FIELD_GROUP,
  )
  const editableFields = [
    fields.title,
    descriptionField,
    fields.attachments,
    ...extraFields,
  ].filter((field): field is WorkspaceFieldShowResponse => Boolean(field))

  const quickFields = [
    fields.members,
    fields.startDate,
    fields.dueDate,
    fields.list,
  ].filter((field): field is WorkspaceFieldShowResponse => Boolean(field))

  const updateRow = useTableRowUpdateMutation({
    onSuccess(data) {
      toast.success(m.views_kanban_row_dialog_record_updated(), {
        description: m.views_kanban_row_dialog_card_updated_successfully(),
      })
      onRowUpdated?.(data)
      // Does not close the task edit here: `handleTaskEditSave` already closes its own,
      // and clearing in the shared onSuccess dropped the task being edited when
      // the save was for another field.
    },
    onError() {
      toast.error(m.views_kanban_row_dialog_update_failed(), {
        description: m.views_kanban_row_dialog_could_not_update_card(),
      })
    },
  })

  // Every PUT of this dialog is for the open card; only the data changes.
  const saveRow = (data: RowPayload): Promise<WorkspaceRowShowResponse> =>
    updateRow.mutateAsync({ slug: tableSlug, rowId: row._id, data })

  const attachments = useKanbanRowAttachments(row, fields.attachments, saveRow)

  const createRow = useTableRowCreateMutation({
    onSuccess(data) {
      toast.success(m.views_kanban_row_dialog_card_duplicated(), {
        description: m.views_kanban_row_dialog_card_duplicated_successfully(),
      })
      onRowDuplicated?.(data)
    },
    onError() {
      toast.error(m.views_kanban_row_dialog_duplicate_failed(), {
        description: m.views_kanban_row_dialog_could_not_duplicate_card(),
      })
    },
  })

  const trashRow = useRowUpdateTrashMutation({
    onSuccess() {
      toast.warning(m.views_kanban_row_dialog_card_deleted(), {
        description: m.views_kanban_row_dialog_card_moved_trash(),
      })
      if (row) onRowDeleted?.(row._id)
      close()
    },
    onError() {
      toast.error(m.views_kanban_row_dialog_delete_failed(), {
        description: m.views_kanban_row_dialog_could_not_delete_card(),
      })
    },
  })

  const editing = useKanbanRowEditing({
    row,
    fields,
    quickFields,
    editableFields,
    initialEditTarget,
    saveRow,
  })
  const {
    editTarget,
    setEditTarget,
    editingFieldSlug,
    quickForm,
    extraForm,
    onValidQuick,
    onValidExtra,
    handleStartEditingField,
  } = editing

  useKanbanRowOutsideClick({
    editing,
    isAddingAttachments: attachments.isAddingAttachments,
    isAttachmentUploading: attachments.isAttachmentUploading,
    attachmentUploadStoragesCount: attachments.attachmentUploadStorages.length,
    onAttachmentAddCancel: attachments.handleAttachmentAddCancel,
  })

  const title = getTitleValue(row, fields.title)
  const members = getMembersFromRow(row, fields.members)
  const progress = getProgressValue(row, fields.progress)
  // The `creator` may arrive **null**: the row is older than the field, or the
  // account that created it was deleted and the populate does not resolve. The name already handled
  // that; the id did not — `row.creator._id`, further down in `rowCreatorId`, brought down
  // the whole dialog render with "Cannot read properties of null".
  //
  // It also covers the case where it comes as a string: an unpopulated ref is still a
  // valid id to compare with the comment author.
  let creatorName: string = m.views_kanban_no_creator()
  let creatorId = readRefId(row.creator) ?? undefined
  const creator = populatedRef(row.creator)
  if (creator) {
    creatorName = creator.name || creator.email || m.views_kanban_no_creator()
    creatorId = creator._id
  }

  // Items for RESENDING (flattened into ids); the read already comes narrowed by the field
  // type. `tasksLoaded` follows the same rule as `commentsLoaded`.
  let tasks: Array<RowFieldGroupItem> = []
  let tasksLoaded = false
  if (fields.tasks) {
    tasks = toGroupItems(readField(row, fields.tasks))
    tasksLoaded = fields.tasks.slug in row
  }
  // RAW sub-rows: it is the populated `autor` that brings the name to the screen. Whoever
  // resends (`normalizeCommentPayload`) flattens into an id when building the payload.
  //
  // The board listing projects `?fields=` without the comments group, so the
  // partial row arrives **without the key**; the detail one arrives with the key. It is the
  // presence of the key -- not the shape of the value -- that separates "has not arrived yet"
  // from "there is no comment".
  let comments: Array<WorkspaceRowShowResponse> = []
  let commentsLoaded = false
  if (fields.comments) {
    comments = readField(row, fields.comments)
    commentsLoaded = fields.comments.slug in row
  }

  const taskState = useKanbanRowTasks({
    tasksField: fields.tasks,
    progressField: fields.progress,
    tasks,
    tasksLoaded,
    saveRow,
  })

  const commentState = useKanbanRowComments({
    commentsField: fields.comments,
    comments,
    commentsLoaded,
    currentUserId,
    profileId: profile?._id,
    saveRow,
  })

  // The form follows `row` by itself (`useRowDraftForm`); when the quick fields set
  // changes, the task being edited closes during render.
  const [seenQuickFieldCount, setSeenQuickFieldCount] = React.useState(
    quickFields.length,
  )
  if (seenQuickFieldCount !== quickFields.length) {
    setSeenQuickFieldCount(quickFields.length)
    taskState.clearTaskEditing()
  }

  const isMember = members.some((member) => refId(member) === currentUserId)

  // The card "Excluir" sends to the trash, which is UPDATE_ROW in the API.
  const canDelete = permission.can('UPDATE_ROW')
  const canEdit = permission.can('UPDATE_ROW')

  const handleCancelSubscription = async (): Promise<void> => {
    if (!fields.members) return
    const updated = members
      .map((member) => refId(member))
      .filter((memberId) => memberId !== currentUserId)

    await saveRow({
      [fields.members.slug]: updated,
    })
  }

  const handleDuplicate = (): void => {
    const payload = buildPayloadFromRow(
      row,
      table.fields.filter((f) => !f.trashed),
    )
    // The copy came out with the same title and was indistinguishable from the original.
    const titleSlug = fields.title?.slug
    // The payload title is the text the row holds (`buildPayloadFromRow`).
    const copiedTitle = readText(row[titleSlug ?? ''])
    if (titleSlug && copiedTitle !== null && titleSlug in payload) {
      payload[titleSlug] = m.views_kanban_copy_title({ title: copiedTitle })
    }
    // `mutate`, not `mutateAsync`: the failure already becomes a toast in `onError`, and the
    // rejected promise went up as an unhandled exception.
    createRow.mutate({
      slug: tableSlug,
      data: payload,
    })
  }
  const isExtraFieldEditable = (field: WorkspaceFieldShowResponse): boolean =>
    field.type !== FIELD_TYPE.REACTION && field.type !== FIELD_TYPE.EVALUATION

  const renderExtraField = (
    field: WorkspaceFieldShowResponse,
  ): React.JSX.Element =>
    renderFieldCell({ field, row, tableSlug, variant: 'nested' })

  const renderExtraFieldEditor = (
    field: WorkspaceFieldShowResponse,
  ): React.JSX.Element => {
    // Without an UploadingProvider in this dialog, clicking outside mid-upload of a
    // FILE field saves the partial storages list. Wrap the body in
    // UploadingProvider and block the commit through useIsUploading (as
    // row-auto-save-form does) if it shows up.
    let editor: React.JSX.Element = (
      <GroupRowsDataTable
        tableSlug={tableSlug}
        rowId={row._id}
        field={field}
        table={table}
      />
    )
    if (field.type !== FIELD_TYPE.FIELD_GROUP) {
      editor = renderRowFormField(field, {
        tableSlug,
        relationship: true,
      }) ?? <span className="text-muted-foreground text-sm">-</span>
    }
    return (
      <AppField
        name={field.slug}
        control={extraForm.control}
      >
        {editor}
      </AppField>
    )
  }

  const submitExtra = (): void => {
    void extraForm.handleSubmit(onValidExtra)()
  }

  const titleField = fields.title
  const attachmentsField = fields.attachments

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] h-full min-h-0">
      <div className="overflow-y-auto p-6 h-full min-h-0">
        <DialogHeader>
          <DialogTitle className="text-2xl font-semibold">
            {titleField && (
              <Button
                type="button"
                variant="ghost"
                className="h-auto justify-start whitespace-normal p-0 text-left text-2xl font-semibold hover:bg-transparent hover:underline cursor-pointer"
                onClick={() => handleStartEditingField(titleField.slug)}
              >
                {title}
              </Button>
            )}
            {!titleField && title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {m.views_kanban_row_dialog_kanban_card_details()}
          </DialogDescription>
        </DialogHeader>

        {fields.title && editingFieldSlug === fields.title.slug && (
          <form
            data-slot="kanban-field-editor"
            className="mt-4 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              submitExtra()
            }}
          >
            {renderExtraFieldEditor(fields.title)}
          </form>
        )}

        <KanbanRowQuickActions
          members={members}
          fields={{
            members: fields.members,
            startDate: fields.startDate,
            dueDate: fields.dueDate,
            list: fields.list,
          }}
          editTarget={editTarget}
          setEditTarget={setEditTarget}
          form={quickForm}
          onValid={onValidQuick}
          tableSlug={tableSlug}
        />

        <KanbanRowQuickSummary
          row={row}
          fields={{
            members: fields.members,
            startDate: fields.startDate,
            dueDate: fields.dueDate,
          }}
          editTarget={editTarget}
          setEditTarget={setEditTarget}
          form={quickForm}
          onValid={onValidQuick}
          tableSlug={tableSlug}
        />

        {descriptionField && (
          <KanbanRowDescriptionSection
            row={row}
            descriptionField={descriptionField}
            editingFieldSlug={editingFieldSlug}
            onStartEdit={handleStartEditingField}
            renderEditor={renderExtraFieldEditor}
            onSubmit={() => settle(extraForm.handleSubmit(onValidExtra)())}
          />
        )}

        {fields.tasks && (
          <KanbanRowTasksSection
            tasks={tasks}
            taskTitle={taskState.taskTitle}
            onTaskTitleChange={taskState.setTaskTitle}
            onTaskToggle={detached(taskState.handleTaskToggle)}
            onTaskDelete={detached(taskState.handleTaskDelete)}
            editingTaskIndex={taskState.editingTaskIndex}
            editingTaskTitle={taskState.editingTaskTitle}
            onTaskEditStart={taskState.handleTaskEditStart}
            onTaskEditChange={taskState.setEditingTaskTitle}
            onTaskEditCancel={taskState.handleTaskEditCancel}
            onTaskEditSave={(...args) =>
              settle(taskState.handleTaskEditSave(...args))
            }
            onTaskAdd={detached(taskState.handleTaskAdd)}
          />
        )}

        {attachmentsField && (
          <KanbanRowAttachmentsSection
            row={row}
            attachmentsField={attachmentsField}
            table={table}
            tableSlug={tableSlug}
            currentUserId={currentUserId}
            updateRow={updateRow}
            attachments={attachments}
            editingFieldSlug={editingFieldSlug}
            onStartEdit={handleStartEditingField}
            onSubmit={submitExtra}
            renderExtraField={renderExtraField}
            renderExtraFieldEditor={renderExtraFieldEditor}
          />
        )}

        {fields.comments && (
          <KanbanRowCommentsSection
            comments={comments}
            isLoaded={commentsLoaded}
            profile={profile ?? undefined}
            currentUserId={currentUserId}
            rowCreatorId={creatorId}
            editingCommentIndex={commentState.editingCommentIndex}
            editingCommentText={commentState.editingCommentText}
            onEditStart={commentState.handleCommentEditStart}
            onEditChange={commentState.setEditingCommentText}
            onEditEditorReady={commentState.handleEditCommentEditorReady}
            onEditCancel={commentState.clearCommentEditing}
            onSave={(...args) =>
              settle(commentState.handleCommentSave(...args))
            }
            isSavingEdit={updateRow.isPending}
            onDelete={commentState.handleCommentDelete}
            commentText={commentState.commentText}
            onCommentTextChange={commentState.setCommentText}
            onCommentEditorReady={commentState.handleCommentEditorReady}
            onAddComment={(...args) =>
              settle(commentState.handleCommentAdd(...args))
            }
            mentions={mentionsConfig}
          />
        )}

        <KanbanRowExtraFieldsSection
          extraFields={extraFields}
          editingFieldSlug={editingFieldSlug}
          isExtraFieldEditable={isExtraFieldEditable}
          onStartEdit={handleStartEditingField}
          onSubmit={() => settle(extraForm.handleSubmit(onValidExtra)())}
          renderExtraField={renderExtraField}
          renderExtraFieldEditor={renderExtraFieldEditor}
        />

        {extraFieldGroups.map((groupField) => (
          <section
            key={groupField._id}
            className="mt-4"
          >
            <KanbanFieldGroupEditor
              row={row}
              field={groupField}
              table={table}
              tableSlug={tableSlug}
              currentUserId={currentUserId}
              updateRow={updateRow}
            />
          </section>
        ))}
      </div>

      <KanbanRowSidebar
        row={row}
        tableSlug={tableSlug}
        listField={fields.list}
        isEditingList={editTarget === 'list'}
        canEdit={canEdit}
        canDelete={canDelete}
        isMember={isMember}
        isTrashing={trashRow.isPending}
        progress={progress}
        creatorName={creatorName}
        closeRef={closeRef}
        onCancelSubscription={detached(handleCancelSubscription)}
        onDuplicate={handleDuplicate}
        onTrash={(closeConfirm) => {
          trashRow.mutate(
            { slug: tableSlug, rowId: row._id },
            { onSuccess: closeConfirm },
          )
        }}
      />
    </div>
  )
}
