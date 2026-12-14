import { storeKey } from '#/lib/local-store'

/**
 * The chat history stored in the browser: the last messages exchanged with
 * the assistant, so the conversation survives F5 and comes back as context in the
 * socket `HISTORY`.
 *
 * One key **per workspace**. With a single key, switching workspaces (which is a
 * hard reload) reread the previous workspace conversation and sent it as context
 * to the new one's assistant; data from one plane leaking into another.
 */

/** Cap on stored messages. */
export const CHAT_HISTORY_MAX = 100

export function chatHistoryKey(workspaceId: string): string {
  return storeKey('chat-history', workspaceId || 'installation')
}

/**
 * The attachment of a chat message, as `POST /chat/upload` returns it. It lives here,
 * and not in `use-chat-socket`, because `mutations/chat.ts` also uses it and
 * `integrations/` does not import from `hooks/`.
 */
export type FileData = {
  type: 'image' | 'pdf'
  filename: string
  content_type?: string
  data_uri?: string
  extracted_text?: string
  page_count?: number
}

// Only what this function reads from the attachment.
type StorableMessage = {
  file?: { data_uri?: string; extracted_text?: string }
}

/**
 * What goes into `localStorage`: the last `CHAT_HISTORY_MAX` messages, and
 * the attachment with metadata only. `data_uri` is the whole file in base64:
 * an image blew the 5 MB quota and `setItem` failed silently, and the
 * file stayed in the browser after the conversation. The text extracted from the PDF is dropped
 * for the same reason.
 */
export function toStoredMessages<TMessage extends StorableMessage>(
  messages: Array<TMessage>,
): Array<TMessage> {
  return messages.slice(-CHAT_HISTORY_MAX).map((message): TMessage => {
    if (!message.file) return message
    const { data_uri: _dataUri, extracted_text: _text, ...file } = message.file
    return { ...message, file }
  })
}
