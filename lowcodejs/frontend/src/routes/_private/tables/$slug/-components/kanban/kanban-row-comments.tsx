import type { Editor as TiptapEditor } from '@tiptap/core'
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
import { Editor, EditorBody } from '#/components/common/rich-editor'
import type { MentionConfig } from '#/components/common/rich-editor'
import { RichText } from '#/components/common/rich-text'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Bubble, BubbleContent } from '#/components/ui/bubble'
import { Button } from '#/components/ui/button'
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from '#/components/ui/message'
import { Spinner } from '#/components/ui/spinner'
import { formatDateIn } from '#/lib/i18n'
import { populatedRef, refId, refInitials } from '#/lib/populated-ref'
import { readMembers, readText } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

/** Rich-editor mention popup, rendered in a portal outside the editor. */
const MENTION_POPUP_SELECTOR =
  '[data-slot="mention-popup-root"],[data-slot="mention-list"]'

/**
 * A card comment: the RAW sub-row of the kanban template field group,
 * with `autor` populated. The three slugs read here are fixed in the template;
 * the rest of the item is not read. Whoever resends the comment flattens it into an id before the
 * payload (`normalizeCommentPayload`), never this component.
 */
export type KanbanComment = WorkspaceRowShowResponse

/**
 * Deleting a comment cannot be undone: confirms first. The local `pending` holds the
 * second click — the removal is by index, and repeating it would erase the neighbor.
 */
function CommentDeleteButton({
  onDelete,
}: {
  readonly onDelete: () => void | Promise<void>
}): React.JSX.Element {
  const [isPending, setIsPending] = React.useState(false)

  async function confirmDelete(close: () => void): Promise<void> {
    setIsPending(true)
    try {
      await onDelete()
      close()
    } finally {
      setIsPending(false)
    }
  }

  return (
    <ConfirmDialog
      render={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
        >
          {m.common_delete()}
        </Button>
      }
      isPending={isPending}
      onConfirm={(close) => void confirmDelete(close)}
    >
      <ConfirmDialogHeader>
        <ConfirmDialogTitle>
          {m.views_kanban_row_comments_delete_comment()}
        </ConfirmDialogTitle>
        <ConfirmDialogDescription>
          {m.views_kanban_row_comments_comment_leaves_card_action_cannot()}
        </ConfirmDialogDescription>
      </ConfirmDialogHeader>
      <ConfirmDialogFooter>
        <ConfirmDialogCancel />
        <ConfirmDialogConfirm>{m.common_delete()}</ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}

export function KanbanRowCommentsSection({
  comments,
  profile,
  currentUserId,
  rowCreatorId,
  editingCommentIndex,
  editingCommentText,
  onEditStart,
  onEditChange,
  onEditEditorReady,
  onEditCancel,
  onSave,
  isSavingEdit = false,
  onDelete,
  commentText,
  onCommentTextChange,
  onCommentEditorReady,
  onAddComment,
  mentions,
  isLoaded,
}: {
  readonly comments: ReadonlyArray<KanbanComment>
  readonly profile?: AdministratorUserShowResponse
  readonly currentUserId: string
  readonly rowCreatorId?: string
  readonly editingCommentIndex: number | null
  readonly editingCommentText: string
  readonly onEditStart: (index: number, comment: KanbanComment) => void
  readonly onEditChange: (value: string) => void
  readonly onEditEditorReady?: (editor: TiptapEditor) => void
  readonly onEditCancel: () => void
  readonly onSave: () => void
  /** Save stays locked while the edit is being written. */
  readonly isSavingEdit?: boolean
  readonly onDelete: (index: number) => void | Promise<void>
  readonly commentText: string
  readonly onCommentTextChange: (value: string) => void
  readonly onCommentEditorReady?: (editor: TiptapEditor) => void
  readonly onAddComment: () => void
  readonly mentions?: MentionConfig
  /**
   * The row already brought the comments field. The board listing sends `?fields=`
   * without it, so an empty list has two meanings -- "has not arrived yet" and
   * "there is no comment" -- and without telling them apart a field the backend stopped
   * returning looks like a broken section.
   */
  readonly isLoaded: boolean
}): React.JSX.Element {
  return (
    <section
      data-slot="kanban-row-comments"
      data-testid="kanban-row-comments"
      className="mt-6 flex flex-col gap-3"
    >
      <h3 className="text-sm font-semibold">
        {m.views_kanban_row_comments_comments()}
      </h3>
      <div className="flex flex-col gap-4">
        {!isLoaded && (
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 text-sm"
          >
            <Spinner aria-hidden />
            {m.views_kanban_row_comments_loading_comments()}
          </p>
        )}
        {isLoaded && comments.length === 0 && (
          <p className="text-muted-foreground text-sm">
            {m.views_kanban_row_comments_no_comments_yet_write_first()}
          </p>
        )}
        {comments.map((comment, index) => {
          // The USER field keeps a list even when it is single; the author is the 1st.
          const rawAuthor = readMembers(comment.autor)[0]
          let author: AdministratorUserShowResponse | string | undefined =
            rawAuthor
          // Only the raw id equals the id text; a populated author never does.
          if (profile && rawAuthor === profile._id) author = profile
          let authorId: string | undefined
          if (author) authorId = refId(author)
          // A populated author prints the name. With only the id left -- an item saved
          // before the populate covered the group --, the `profile` above resolves the
          // user itself; printing the raw string would show an ObjectId.
          let resolvedAuthor: AdministratorUserShowResponse | string = ''
          let authorLabel: string = m.common_user()
          const populatedAuthor = populatedRef(author)
          if (populatedAuthor) {
            resolvedAuthor = populatedAuthor
            authorLabel =
              populatedAuthor.name || populatedAuthor.email || m.common_user()
          }
          const canManage =
            authorId === currentUserId || rowCreatorId === currentUserId
          let dateLabel = ''
          const date = readText(comment.data)
          if (date) dateLabel = formatDateIn(date, 'dd/MM/yyyy HH:mm')

          const isOwn = authorId === currentUserId
          // All on the left, as it always was: aligning one's own to the right
          // turned it into a chat layout and changed the list design.
          const align = 'start'
          const isEditing = editingCommentIndex === index
          let bubbleVariant: 'tinted' | 'muted' = 'muted'
          if (isOwn) bubbleVariant = 'tinted'
          const body = readText(comment.comentario) ?? ''

          return (
            <Message
              key={index}
              align={align}
            >
              <MessageAvatar>
                <Avatar size="sm">
                  <AvatarFallback className="text-meta">
                    {refInitials(resolvedAuthor)}
                  </AvatarFallback>
                </Avatar>
              </MessageAvatar>
              <MessageContent className="gap-1">
                <MessageHeader className="gap-2">
                  <span className="text-foreground">{authorLabel}</span>
                  <span className="font-normal">{dateLabel}</span>
                </MessageHeader>

                {isEditing && (
                  <div className="flex flex-col gap-2">
                    <div data-testid="kanban-comment-edit-input">
                      <Editor
                        variant="compact"
                        availableModes={['rich']}
                        value={editingCommentText}
                        onChange={onEditChange}
                        // No debounce: Save writes what is in the state.
                        debounceMs={0}
                        placeholder={m.views_kanban_row_comments_edit_comment()}
                        focusKey={`edit-${index}`}
                        mentions={mentions}
                        onEditorReady={(editor) => {
                          onEditEditorReady?.(editor)
                          // Esc cancels the edit without closing the card: the
                          // Dialog would close on Esc and take the text along.
                          // With the mention popup open, Esc belongs to it.
                          editor.view.dom.addEventListener(
                            'keydown',
                            (event) => {
                              if (event.key !== 'Escape') return
                              if (
                                document.querySelector(MENTION_POPUP_SELECTOR)
                              )
                                return
                              event.stopPropagation()
                              event.preventDefault()
                              onEditCancel()
                            },
                          )
                        }}
                      >
                        <EditorBody />
                      </Editor>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid="kanban-comment-edit-cancel"
                        onClick={onEditCancel}
                      >
                        {m.common_cancel()}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        data-testid="kanban-comment-edit-save"
                        disabled={isSavingEdit}
                        onClick={onSave}
                      >
                        {m.common_save()}
                      </Button>
                    </div>
                  </div>
                )}

                {!isEditing && (
                  <Bubble variant={bubbleVariant}>
                    <BubbleContent>
                      <RichText
                        className="text-sm"
                        content={body}
                      />
                    </BubbleContent>
                  </Bubble>
                )}

                {canManage && !isEditing && (
                  <MessageFooter className="gap-1 px-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="cursor-pointer"
                      onClick={() => onEditStart(index, comment)}
                    >
                      {m.common_edit()}
                    </Button>
                    <CommentDeleteButton onDelete={() => onDelete(index)} />
                  </MessageFooter>
                )}
              </MessageContent>
            </Message>
          )
        })}
      </div>

      <div className="flex flex-col gap-2">
        <div data-testid="kanban-comment-input">
          <Editor
            variant="compact"
            availableModes={['rich']}
            value={commentText}
            onChange={onCommentTextChange}
            // No debounce, like the forum composer: "Enviar" right after
            // typing read the still empty state and sent nothing (VIEW-KANBAN-04).
            debounceMs={0}
            placeholder={m.views_kanban_row_comments_write_comment()}
            mentions={mentions}
            onEditorReady={onCommentEditorReady}
          >
            <EditorBody />
          </Editor>
        </div>
        <div className="flex justify-end">
          <Button
            type="button"
            onClick={onAddComment}
            data-testid="kanban-comment-submit-btn"
            className="cursor-pointer"
          >
            {m.views_kanban_row_comments_send_comment()}
          </Button>
        </div>
      </div>
    </section>
  )
}
