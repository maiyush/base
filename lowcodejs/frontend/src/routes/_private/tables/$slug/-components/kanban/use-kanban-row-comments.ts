import type { Editor as TiptapEditor } from '@tiptap/core'
import React from 'react'
import { toast } from 'sonner'

import { extractMentionIds } from '#/components/common/rich-editor'
import { readIds, readText, toGroupItem } from '#/lib/row-read'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { SaveRow } from './kanban-row-dialog-types'

type UseKanbanRowCommentsParams = {
  readonly commentsField: WorkspaceFieldShowResponse | undefined
  readonly comments: Array<WorkspaceRowShowResponse>
  readonly commentsLoaded: boolean
  readonly currentUserId: string
  readonly profileId: string | undefined
  readonly saveRow: SaveRow
}

type KanbanRowComments = {
  readonly commentText: string
  readonly setCommentText: (value: string) => void
  readonly editingCommentIndex: number | null
  readonly editingCommentText: string
  readonly setEditingCommentText: (value: string) => void
  readonly handleCommentEditStart: (
    index: number,
    comment: WorkspaceRowShowResponse,
  ) => void
  readonly handleCommentEditorReady: (editor: TiptapEditor | null) => void
  readonly handleEditCommentEditorReady: (editor: TiptapEditor | null) => void
  readonly clearCommentEditing: () => void
  readonly handleCommentAdd: () => Promise<void>
  readonly handleCommentSave: () => Promise<void>
  readonly handleCommentDelete: (index: number) => Promise<void>
}

const normalizeCommentPayload = (
  comment: WorkspaceRowShowResponse,
): {
  autor: Array<string>
  mencoes: Array<string>
  'mencoes-notificadas': string
} => {
  const notifiedMentions = readText(comment['mencoes-notificadas']) ?? '[]'
  // `toGroupItem` flattens the populated refs and drops the native
  // `creator`/`updater`, which come back as objects: the item going out of here is
  // resent whole, and only the id survives the payload.
  return {
    ...toGroupItem(comment),
    autor: readIds(comment.autor),
    mencoes: readIds(comment.mencoes),
    'mencoes-notificadas': notifiedMentions,
  }
}

/** The card comments: the new/edit drafts, the editors and every save that rewrites the group. */
export function useKanbanRowComments({
  commentsField,
  comments,
  commentsLoaded,
  currentUserId,
  profileId,
  saveRow,
}: UseKanbanRowCommentsParams): KanbanRowComments {
  const [commentText, setCommentText] = React.useState('')
  const commentEditorRef = React.useRef<TiptapEditor | null>(null)
  const editCommentEditorRef = React.useRef<TiptapEditor | null>(null)
  const [editingCommentIndex, setEditingCommentIndex] = React.useState<
    number | null
  >(null)
  const [editingCommentText, setEditingCommentText] = React.useState('')

  const handleCommentAdd = async (): Promise<void> => {
    if (!commentsField || !commentText.trim()) return
    // The submit rewrites the whole array from what is in memory. With the
    // listing partial row (without the group key) that saves only the new
    // comment and **erases the old ones** -- silent data loss.
    if (!commentsLoaded) {
      toast.error(m.views_kanban_row_dialog_comments_still_loading(), {
        description:
          m.views_kanban_row_dialog_wait_card_finish_opening_comment(),
      })
      return
    }
    const authorId = currentUserId || profileId || ''
    const mentionIds = extractMentionIds(commentEditorRef.current)
    const updated = [
      ...comments.map(normalizeCommentPayload),
      {
        comentario: commentText.trim(),
        autor: readIds(authorId),
        data: new Date().toISOString(),
        mencoes: mentionIds,
        'mencoes-notificadas': '[]',
      },
    ]
    await saveRow({
      [commentsField.slug]: updated,
    })
    setCommentText('')
  }

  const clearCommentEditing = (): void => {
    setEditingCommentIndex(null)
    setEditingCommentText('')
  }

  const handleCommentEditStart = (
    index: number,
    comment: WorkspaceRowShowResponse,
  ): void => {
    setEditingCommentIndex(index)
    setEditingCommentText(textOf(comment.comentario ?? ''))
  }

  const handleCommentSave = async (): Promise<void> => {
    if (editingCommentIndex === null || !commentsField) return
    // An emptied comment does not save (use Excluir to erase).
    if (!editingCommentText.trim()) {
      clearCommentEditing()
      return
    }
    const editMentionIds = extractMentionIds(editCommentEditorRef.current)
    const updated = comments.map((comment, index) => {
      if (index !== editingCommentIndex) {
        return normalizeCommentPayload(comment)
      }
      return {
        ...normalizeCommentPayload(comment),
        comentario: editingCommentText.trim(),
        mencoes: editMentionIds,
      }
    })
    try {
      await saveRow({
        [commentsField.slug]: updated,
      })
      clearCommentEditing()
    } catch {
      // The mutation `onError` already warned; the edit stays open with the text.
    }
  }

  const handleCommentDelete = async (index: number): Promise<void> => {
    if (!commentsField) return
    const updated = comments
      .filter((_, i) => i !== index)
      .map(normalizeCommentPayload)
    await saveRow({
      [commentsField.slug]: updated,
    })
  }

  const handleCommentEditorReady = (editor: TiptapEditor | null): void => {
    commentEditorRef.current = editor
  }

  const handleEditCommentEditorReady = (editor: TiptapEditor | null): void => {
    editCommentEditorRef.current = editor
  }

  return {
    commentText,
    setCommentText,
    editingCommentIndex,
    editingCommentText,
    setEditingCommentText,
    handleCommentEditStart,
    handleCommentEditorReady,
    handleEditCommentEditorReady,
    clearCommentEditing,
    handleCommentAdd,
    handleCommentSave,
    handleCommentDelete,
  }
}
