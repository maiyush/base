import { FileIcon, PaperPlaneTiltIcon, TrashIcon } from '@phosphor-icons/react'
import type { Editor as TiptapEditor } from '@tiptap/core'
import React from 'react'

import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import {
  Editor,
  EditorBody,
  EditorToolbar,
} from '#/components/common/rich-editor'
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from '#/components/ui/attachment'
import { Button } from '#/components/ui/button'
import { useUserMentionSearch } from '#/hooks/use-user-mention-search'
import { cn } from '#/lib/cn'
import { refLabel } from '#/lib/populated-ref'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  WorkspaceFileShowResponse,
} from '@lowcodejs/shared'

import {
  ForumComposerContext,
  useForumComposerContext,
} from './forum-composer-context'
import type { ForumComposerLayout } from './forum-types'
import { ForumUserMultiSelect } from './forum-user-multi-select'

/**
 * The forum message composer, in parts (frontend.md §6.1). The root
 * keeps the layout (side or below) and the upload in flight; the parts read from the
 * context. Whoever mounts it decides what shows: the reply only exists when there is a
 * replied message, "Cancelar" only when editing.
 */
export function ForumComposer({
  layout,
  children,
}: {
  readonly layout: ForumComposerLayout
  readonly children: React.ReactNode
}): React.JSX.Element {
  const [isUploading, setUploading] = React.useState(false)
  const value = { layout, isUploading, setUploading }

  return (
    <ForumComposerContext value={value}>
      <div
        data-slot="forum-composer"
        data-testid="forum-composer"
        data-layout={layout}
        className="flex max-h-[40vh] shrink-0 flex-col gap-2 overflow-y-auto border-t p-3 data-[layout=side]:max-h-none data-[layout=side]:min-h-0 data-[layout=side]:w-90 data-[layout=side]:gap-3 data-[layout=side]:border-t-0 data-[layout=side]:border-l data-[layout=side]:p-4"
      >
        {children}
      </div>
    </ForumComposerContext>
  )
}

/** "Respondendo a ...", with the reply cancel. */
export function ForumComposerReply({
  author,
  onCancel,
}: {
  readonly author?: AdministratorUserShowResponse | string | null
  readonly onCancel: () => void
}): React.JSX.Element {
  return (
    <div
      data-slot="forum-composer-reply"
      className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-xs"
    >
      <span>
        {m.views_forum_composer_replying()} {refLabel(author, 'mensagem')}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={onCancel}
      >
        {m.common_cancel()}
      </Button>
    </div>
  )
}

/** The message text, with user mentions. */
export function ForumComposerEditor({
  value,
  onChange,
  focusKey,
  onEditorReady,
}: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly focusKey?: string | number
  readonly onEditorReady?: (editor: TiptapEditor) => void
}): React.JSX.Element {
  const { layout } = useForumComposerContext('ForumComposerEditor')
  const mentionSearch = useUserMentionSearch()
  // The composer has no visible label (the channel is above it); the editable
  // area still needs a name (axe `aria-input-field-name`).
  const labelId = React.useId()

  return (
    <React.Fragment>
      <span
        id={labelId}
        className="sr-only"
      >
        {m.views_forum_composer_message()}
      </span>
      <Editor
        ariaLabelledBy={labelId}
        value={value}
        onChange={onChange}
        debounceMs={0}
        variant="compact"
        focusKey={focusKey}
        className={cn(
          layout === 'side' && 'max-h-none',
          layout !== 'side' && 'max-h-50 min-h-30 p-0 gap-2',
        )}
        mentions={{ enabled: true, resolvePage: mentionSearch.resolvePage }}
        onEditorReady={onEditorReady}
      >
        <EditorToolbar />
        <EditorBody />
      </Editor>
    </React.Fragment>
  )
}

/** The already uploaded attachments, each with its remove. */
export function ForumComposerAttachments({
  storages,
  onRemove,
}: {
  readonly storages: ReadonlyArray<WorkspaceFileShowResponse>
  readonly onRemove: (storageId: string) => void
}): React.JSX.Element | null {
  if (storages.length === 0) return null

  return (
    <AttachmentGroup data-slot="forum-composer-attachments">
      {storages.map((file) => (
        <Attachment
          key={file._id}
          size="xs"
        >
          <AttachmentMedia>
            <FileIcon />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle className="max-w-40">
              {file.originalName}
            </AttachmentTitle>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction
              aria-label={m.views_forum_composer_remove_attachment({
                originalName: file.originalName,
              })}
              onClick={() => onRemove(file._id)}
            >
              <TrashIcon />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      ))}
    </AttachmentGroup>
  )
}

/** The bottom row: mentions, attach, send and cancel the edit. */
export function ForumComposerActions({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      data-slot="forum-composer-actions"
      className="flex items-center gap-3 flex-wrap"
    >
      {children}
    </div>
  )
}

export function ForumComposerMentions({
  value,
  onChange,
}: {
  readonly value: Array<string>
  readonly onChange: (value: Array<string>) => void
}): React.JSX.Element {
  return (
    <div
      data-slot="forum-composer-mentions"
      className="flex-1"
    >
      <ForumUserMultiSelect
        aria-label={m.views_forum_composer_mention_users()}
        value={value}
        onChange={onChange}
      />
    </div>
  )
}

/** The attach: records the upload in flight in the context, and the submit waits. */
export function ForumComposerUpload({
  files,
  onFilesChange,
  onStoragesChange,
}: {
  readonly files: Array<File>
  readonly onFilesChange: (value: Array<File>) => void
  readonly onStoragesChange: (
    storages: Array<WorkspaceFileShowResponse>,
  ) => void
}): React.JSX.Element {
  const { setUploading } = useForumComposerContext('ForumComposerUpload')

  return (
    <FileUploadWithStorage
      value={files}
      onValueChange={onFilesChange}
      onStorageChange={onStoragesChange}
      onUploadingChange={setUploading}
      maxFiles={5}
      compact={true}
    />
  )
}

/** Send, or "Salvar" when the message is being edited. */
export function ForumComposerSend({
  onSend,
  isEditing,
}: {
  readonly onSend: () => void
  readonly isEditing: boolean
}): React.JSX.Element {
  const { isUploading } = useForumComposerContext('ForumComposerSend')

  return (
    <Button
      data-slot="forum-composer-send"
      data-testid="forum-send-btn"
      type="button"
      onClick={onSend}
      className="cursor-pointer w-full"
      disabled={isUploading}
    >
      <PaperPlaneTiltIcon data-icon="inline-start" />
      {isEditing && m.common_save()}
      {!isEditing && m.views_forum_composer_send()}
    </Button>
  )
}

export function ForumComposerCancelEdit({
  onClick,
}: {
  readonly onClick: () => void
}): React.JSX.Element {
  return (
    <Button
      data-slot="forum-composer-cancel-edit"
      type="button"
      variant="ghost"
      onClick={onClick}
      className="cursor-pointer"
    >
      {m.common_cancel()}
    </Button>
  )
}
