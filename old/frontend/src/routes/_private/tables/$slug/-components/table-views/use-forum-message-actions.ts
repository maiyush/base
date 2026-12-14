import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { extractMentionIds } from '#/components/common/rich-editor'
import { RichTextContent } from '#/components/common/rich-text'
import {
  useForumMessageCreateMutation,
  useForumMessageDeleteMutation,
  useForumMessageUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import type { useTableRowUpdateMutation } from '#/integrations/tanstack-query/mutations/row'
import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import {
  serializeReactions,
  toggleReaction as toggleReactionEntry,
} from '#/lib/forum-helpers'
import { readReactions, readRefId, readRows } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  RowFieldGroupItem,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import type { ForumComposerState } from './use-forum-composer-state'
import type { ForumChannelFields } from '../forum/forum-channels'
import { buildForumMessagesPayload } from '../forum/forum-messages'
import type { ForumMessageFields } from '../forum/forum-messages'
import type { ForumMessage } from '../forum/forum-types'

type UseForumMessageActionsParams = {
  readonly tableSlug: string
  readonly activeRow: WorkspaceRowShowResponse | null
  readonly messagesField: ForumChannelFields['messages']
  readonly messageFields: ForumMessageFields
  readonly messages: Array<ForumMessage>
  readonly currentUserId: string
  readonly canAccessChannel: (row: WorkspaceRowShowResponse) => boolean
  readonly updateRow: ReturnType<typeof useTableRowUpdateMutation>
  readonly composer: ForumComposerState
  readonly refreshRowById: (rowId: string) => Promise<void>
}

type ForumMessageActions = {
  readonly handleSend: () => Promise<void>
  readonly handleDelete: (index: number, close: () => void) => Promise<void>
  readonly toggleReaction: (
    messageIndex: number,
    emoji: string,
  ) => Promise<void>
}

/**
 * Send, edit, delete and react to the messages of the open channel. The channel
 * state (which one is open, the unseen mentions) stays with the view.
 */
function useForumMessageActions({
  tableSlug,
  activeRow,
  messagesField,
  messageFields,
  messages,
  currentUserId,
  canAccessChannel,
  updateRow,
  composer,
  refreshRowById,
}: UseForumMessageActionsParams): ForumMessageActions {
  const queryClient = useQueryClient()

  // Only each mutation `mutateAsync` (stable): the whole object changes on
  // every render and would recreate the callbacks that use it.
  const { mutateAsync: createMessage } = useForumMessageCreateMutation()
  const { mutateAsync: updateMessage } = useForumMessageUpdateMutation()
  const { mutateAsync: deleteMessage } = useForumMessageDeleteMutation()

  const messageIdField = messageFields.id
  const messageReactionsField = messageFields.reactions

  const buildMessagesPayload = (
    messagesValue: Array<WorkspaceRowShowResponse>,
  ): Array<RowFieldGroupItem> => {
    if (!messagesField) return []
    return buildForumMessagesPayload(
      messagesValue,
      messageFields,
      currentUserId,
    )
  }

  const applyMessagesUpdate = async (
    nextMessages: Array<WorkspaceRowShowResponse>,
  ): Promise<void> => {
    if (!activeRow || !messagesField) return
    const payload = buildMessagesPayload(nextMessages)
    await updateRow.mutateAsync({
      slug: tableSlug,
      rowId: activeRow._id,
      data: {
        [messagesField.slug]: payload,
      },
    })
  }

  const handleSend = async (): Promise<void> => {
    if (!activeRow || !messagesField) return
    if (!canAccessChannel(activeRow)) {
      toast.warning(
        m.views_table_forum_view_only_members_channel_send_messages(),
      )
      return
    }
    if (!currentUserId) {
      toast.warning(m.views_table_forum_view_unidentified_user())
      return
    }

    const { text: formText, mentions: formMentions } =
      composer.composerForm.getValues()
    const editorMentionIds = extractMentionIds(
      composer.composerEditorRef.current,
    )
    const mentions = Array.from(new Set([...editorMentionIds, ...formMentions]))
    const hasText = !RichTextContent.isEmpty(formText)
    const hasAttachments = composer.composerStorages.length > 0

    if (!hasText && !hasAttachments) {
      toast.warning(m.views_table_forum_view_write_message_add_attachment())
      return
    }

    // The values come out before the `try`: compiler 1.0 does not compile `??`, `||`
    // or a ternary inside try/catch.
    const attachments = composer.composerStorages.map((storage) => storage._id)
    const payload = {
      text: formText || '',
      mentions,
      attachments,
      replyTo: composer.replyToId ?? null,
    }
    let editingMessage: ForumMessage | null = null
    if (composer.editingIndex !== null) {
      editingMessage = messages[composer.editingIndex] ?? null
      if (!editingMessage) return
    }

    try {
      if (editingMessage) {
        await updateMessage({
          slug: tableSlug,
          rowId: activeRow._id,
          messageId: editingMessage.id,
          body: payload,
        })
      } else {
        await createMessage({
          slug: tableSlug,
          rowId: activeRow._id,
          body: payload,
        })
      }

      await refreshRowById(activeRow._id)
      composer.resetComposer()
      composer.bumpFocus()
    } catch {
      toast.error(m.views_table_forum_view_error_sending_message(), {
        description: m.views_table_forum_view_could_not_save_message_channel(),
      })
    }
  }

  const handleDelete = async (
    index: number,
    close: () => void,
  ): Promise<void> => {
    if (!activeRow) return
    const message = messages[index]
    if (!message) return

    try {
      await deleteMessage({
        slug: tableSlug,
        rowId: activeRow._id,
        messageId: message.id,
      })
      await refreshRowById(activeRow._id)
      close()
    } catch {
      toast.error(m.views_table_forum_view_error_deleting_message(), {
        description: m.views_table_forum_view_only_delete_messages_sent(),
      })
    }
  }

  const toggleReaction = async (
    messageIndex: number,
    emoji: string,
  ): Promise<void> => {
    if (!currentUserId || !messageReactionsField) return
    if (!activeRow || !messagesField) return
    const message = messages[messageIndex]
    if (!message) return

    // The reaction saves the WHOLE messages array. Starting from the last poll
    // `rawMessages` erased what another user sent after it:
    // reads the channel now and finds the message by id, not by index.
    const freshRow = await queryClient.query({
      ...rowQueryOptions(tableSlug, activeRow._id),
      staleTime: 0,
    })
    const freshMessages = readRows(freshRow[messagesField.slug])
    let freshIndex = messageIndex
    if (messageIdField) {
      freshIndex = freshMessages.findIndex(
        (item) => readRefId(item[messageIdField.slug]) === message.id,
      )
    }
    const freshMessage = freshMessages[freshIndex]
    if (!freshMessage) return

    const entries = toggleReactionEntry(
      readReactions(freshMessage[messageReactionsField.slug]),
      emoji,
      currentUserId,
    )

    const nextMessages = [...freshMessages]
    // Raw item plus the reaction: whoever flattens for the submit is
    // `buildMessagesPayload`, only once, inside `applyMessagesUpdate`.
    const base: WorkspaceRowShowResponse = {
      ...freshMessage,
      [messageReactionsField.slug]: serializeReactions(entries),
    }
    nextMessages[freshIndex] = base
    await applyMessagesUpdate(nextMessages)
    await refreshRowById(activeRow._id)
  }

  return { handleSend, handleDelete, toggleReaction }
}

export { useForumMessageActions }
