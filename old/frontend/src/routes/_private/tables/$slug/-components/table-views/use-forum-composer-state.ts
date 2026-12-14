import type { Editor as TiptapEditor } from '@tiptap/core'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import { readRefId } from '#/lib/row-read'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

import type { ForumMessage } from '../forum/forum-types'

type ForumComposerValues = {
  readonly text: string
  readonly mentions: Array<string>
  readonly files: Array<File>
}

type ForumComposerState = {
  readonly composerForm: UseFormReturn<ForumComposerValues>
  readonly composerText: string
  readonly composerMentions: Array<string>
  readonly composerFiles: Array<File>
  readonly composerStorages: Array<WorkspaceFileShowResponse>
  readonly setComposerStorages: React.Dispatch<
    React.SetStateAction<Array<WorkspaceFileShowResponse>>
  >
  readonly composerEditorRef: React.RefObject<TiptapEditor | null>
  readonly replyToId: string | null
  readonly setReplyToId: React.Dispatch<React.SetStateAction<string | null>>
  readonly editingIndex: number | null
  readonly focusTick: number
  readonly bumpFocus: () => void
  readonly startReply: (messageId: string | null) => void
  readonly startEdit: (
    index: number,
    messages: ReadonlyArray<ForumMessage>,
  ) => void
  readonly resetComposer: () => void
  readonly handleEditorReady: (editor: TiptapEditor) => void
}

/**
 * The composer of the forum: the form (text, mentions, files), the attachments
 * already uploaded, the reply target and the message being edited. The channel
 * the person has open only moves focus here; everything else is the view's.
 */
function useForumComposerState(activeRowId: string | null): ForumComposerState {
  const [composerStorages, setComposerStorages] = React.useState<
    Array<WorkspaceFileShowResponse>
  >([])
  const [replyToId, setReplyToId] = React.useState<string | null>(null)
  const [editingIndex, setEditingIndex] = React.useState<number | null>(null)
  const composerEditorRef = React.useRef<TiptapEditor | null>(null)
  const [focusTick, setFocusTick] = React.useState(0)

  const previousActiveRowIdRef = React.useRef<string | null>(null)
  const bumpFocus = (): void => {
    setFocusTick((value) => value + 1)
  }

  React.useEffect(() => {
    // Only a channel switch by the person moves focus to the composer. The first
    // channel is picked by itself on load (the first of the list, or the one from the
    // link); focusing there stole focus from the just-opened page, before whoever
    // uses a keyboard or screen reader knew where they were.
    const previous = previousActiveRowIdRef.current
    previousActiveRowIdRef.current = activeRowId
    if (activeRowId && previous) setFocusTick((value) => value + 1)
  }, [activeRowId])

  // Replying moves focus to the composer: in the event, with no effect watching the
  // target (react.dev/learn/you-might-not-need-an-effect).
  function startReply(messageId: string | null): void {
    setReplyToId(messageId)
    if (messageId) bumpFocus()
  }

  const composerForm = useForm<ForumComposerValues>({
    defaultValues: {
      text: '',
      mentions: Array<string>(),
      files: Array<File>(),
    },
    mode: 'onTouched',
  })

  const composerText = useWatch({
    control: composerForm.control,
    name: 'text',
  })
  const composerMentions = useWatch({
    control: composerForm.control,
    name: 'mentions',
  })
  const composerFiles = useWatch({
    control: composerForm.control,
    name: 'files',
  })

  const resetComposer = (): void => {
    setComposerStorages([])
    composerForm.reset({
      text: '',
      mentions: [],
      files: [],
    })
    setReplyToId(null)
    setEditingIndex(null)
  }

  const startEdit = (
    index: number,
    messages: ReadonlyArray<ForumMessage>,
  ): void => {
    // `index` comes from the `messages` `map`: the message always exists.
    const message = messages[index]
    if (!message) return
    const mentionIds = message.mentions
      .map((mention) => readRefId(mention))
      .filter((item): item is string => Boolean(item))
    composerForm.reset({
      text: message.text || '',
      mentions: mentionIds,
      files: [],
    })
    composerForm.setValue('text', message.text || '')
    setComposerStorages(message.attachments)
    setReplyToId(message.replyTo ?? null)
    setEditingIndex(index)
    bumpFocus()
  }

  const handleEditorReady = (editor: TiptapEditor): void => {
    composerEditorRef.current = editor
  }

  return {
    composerForm,
    composerText,
    composerMentions,
    composerFiles,
    composerStorages,
    setComposerStorages,
    composerEditorRef,
    replyToId,
    setReplyToId,
    editingIndex,
    focusTick,
    bumpFocus,
    startReply,
    startEdit,
    resetComposer,
    handleEditorReady,
  }
}

export { useForumComposerState }
export type { ForumComposerState }
