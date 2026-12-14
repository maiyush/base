import { isValidDate } from '#/lib/date-only'
import { FIELD_TYPE } from '#/lib/entity'
import { formatDateIn } from '#/lib/i18n'
import {
  isListValue,
  isStorageDocument,
  readList,
  readMembers,
  readReactions,
  readRefId,
  readRefIds,
  readText,
  toGroupFieldValue,
  toGroupItem,
  toGroupItems,
} from '#/lib/row-read'
import { uuid } from '#/lib/uuid'
import type {
  Merge,
  RowFieldGroupItem,
  WorkspaceFieldShowResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
} from '@lowcodejs/shared'

import type { ForumDocument, ForumMessage } from './forum-types'

// The field slice the forum reads from the messages group.
type ForumGroupField = Pick<
  WorkspaceFieldShowResponse,
  'slug' | 'type' | 'multiple'
>

type MessageDate = {
  readonly dateValue: string | null
  readonly dateLabel: string
}

type ForumMentionAlert = Merge<
  MessageDate,
  {
    readonly channelId: string
    readonly messageId: string
  }
>

type SeenMentions = Record<string, Array<string>>

/** The messages group fields, each one by the forum template slug. */
type ForumMessageFields = {
  /** All the group fields, in its order: it is what the submit saves. */
  readonly all: Array<ForumGroupField>
  readonly id: ForumGroupField | undefined
  readonly text: ForumGroupField | undefined
  readonly author: ForumGroupField | undefined
  readonly date: ForumGroupField | undefined
  readonly attachments: ForumGroupField | undefined
  readonly mentions: ForumGroupField | undefined
  readonly reply: ForumGroupField | undefined
  readonly reactions: ForumGroupField | undefined
  readonly mentionSeen: ForumGroupField | undefined
}

// The forum only reads slug/type/multiple of the messages group fields; the
// fallback is born with that slice and the real group fits it without conversion.
const FALLBACK_GROUP_FIELDS: Array<ForumGroupField> = [
  { slug: 'mensagem-id', type: FIELD_TYPE.TEXT_SHORT, multiple: false },
  { slug: 'texto', type: FIELD_TYPE.TEXT_LONG, multiple: false },
  { slug: 'autor', type: FIELD_TYPE.USER, multiple: false },
  { slug: 'data', type: FIELD_TYPE.DATE, multiple: false },
  { slug: 'anexos', type: FIELD_TYPE.FILE, multiple: true },
  { slug: 'mencoes', type: FIELD_TYPE.USER, multiple: true },
  { slug: 'resposta', type: FIELD_TYPE.TEXT_SHORT, multiple: false },
  { slug: 'reacoes', type: FIELD_TYPE.TEXT_LONG, multiple: false },
  {
    slug: 'mencoes-visualizadas',
    type: FIELD_TYPE.USER,
    multiple: true,
  },
]

/**
 * The message date: the saved value (sorts the alerts) and the
 * `dd/MM/yyyy HH:mm` label. An invalid date stays without a label, instead of bringing down
 * `format`.
 */
function readMessageDate(
  value: WorkspaceRowFieldValueResponse | undefined,
): MessageDate {
  const raw = readText(value)
  if (raw === null) return { dateValue: null, dateLabel: '' }
  if (!raw || !isValidDate(new Date(raw))) {
    return { dateValue: raw, dateLabel: '' }
  }
  const dateLabel = formatDateIn(raw, 'dd/MM/yyyy HH:mm')
  return { dateValue: raw, dateLabel }
}

/** The value of a messages group field; without the field, nothing. */
function readGroupValue<T>(
  record: Readonly<Record<string, T>>,
  field: ForumGroupField | undefined,
): T | undefined {
  if (!field) return undefined
  return record[field.slug]
}

/**
 * The messages group fields: the ones of the group configured on the table or, without
 * it, the forum template ones.
 */
function resolveForumMessageFields(
  messagesGroup: WorkspaceTableGroupResponse | null | undefined,
): ForumMessageFields {
  let resolvedGroupFields: Array<ForumGroupField> = FALLBACK_GROUP_FIELDS
  const groupFields = messagesGroup?.fields ?? []
  if (groupFields.length > 0) resolvedGroupFields = groupFields
  const find = (slug: string): ForumGroupField | undefined =>
    resolvedGroupFields.find((f) => f.slug === slug)

  return {
    all: resolvedGroupFields,
    id: find('mensagem-id'),
    text: find('texto'),
    author: find('autor'),
    date: find('data'),
    attachments: find('anexos'),
    mentions: find('mencoes'),
    reply: find('resposta'),
    reactions: find('reacoes'),
    mentionSeen: find('mencoes-visualizadas'),
  }
}

/** The raw messages group sub-rows read as screen messages. */
function readForumMessages(
  rawMessages: Array<WorkspaceRowShowResponse>,
  fields: ForumMessageFields,
): Array<ForumMessage> {
  return rawMessages.map((message: WorkspaceRowShowResponse, index) => {
    const messageRecord: WorkspaceRowShowResponse = message

    const read = (
      field: ForumGroupField | undefined,
    ): WorkspaceRowFieldValueResponse =>
      readGroupValue(messageRecord, field) ?? null

    const id = readRefId(read(fields.id)) ?? `message-${index}`

    const text = readText(read(fields.text)) ?? ''

    const authorList = readMembers(read(fields.author))
    const author = authorList[0] ?? null
    const authorId = readRefId(author)

    const { dateValue, dateLabel } = readMessageDate(
      fields.date && messageRecord[fields.date.slug],
    )

    const attachments = readList(read(fields.attachments)).filter(
      isStorageDocument,
    )
    const mentions = readMembers(read(fields.mentions))
    const replyTo = readText(read(fields.reply))
    const reactions = readReactions(read(fields.reactions))

    return {
      id,
      text,
      author,
      authorId,
      dateLabel,
      dateValue,
      attachments,
      mentions,
      replyTo,
      reactions,
      raw: messageRecord,
    }
  })
}

/** The attachments of every message, for the documents tab. */
function collectForumDocuments(
  messages: Array<ForumMessage>,
): Array<ForumDocument> {
  const documents: Array<ForumDocument> = []
  for (const message of messages) {
    for (const attachment of message.attachments) {
      documents.push({
        messageId: message.id,
        file: attachment,
        author: message.author,
        dateLabel: message.dateLabel,
      })
    }
  }
  return documents
}

/**
 * The mentions of the user not seen yet, per channel, from oldest to
 * newest. A mention the user wrote does not count.
 */
function collectMentionAlerts(
  rows: Array<WorkspaceRowShowResponse>,
  messagesField: WorkspaceFieldShowResponse | undefined,
  fields: ForumMessageFields,
  currentUserId: string,
): Map<string, Array<ForumMentionAlert>> {
  const next = new Map<string, Array<ForumMentionAlert>>()

  const mentionsField = fields.mentions
  if (!currentUserId || !messagesField || !mentionsField) return next

  for (const row of rows) {
    const rawChannelMessages = row[messagesField.slug]
    const channelMessages = toGroupItems(rawChannelMessages)

    for (const [index, messageRecord] of channelMessages.entries()) {
      const mentionIds = readRefIds(messageRecord[mentionsField.slug])
      if (!mentionIds.includes(currentUserId)) continue
      const seenIds = readRefIds(
        readGroupValue(messageRecord, fields.mentionSeen) ?? null,
      )
      if (seenIds.includes(currentUserId)) continue

      const authorCandidates = readRefIds(
        readGroupValue(messageRecord, fields.author) ?? null,
      )
      const authorId = authorCandidates[0] ?? null
      if (authorId && authorId === currentUserId) continue

      const messageId =
        (fields.id && readRefId(messageRecord[fields.id.slug])) ??
        `message-${index}`
      const { dateValue, dateLabel } = readMessageDate(
        fields.date && messageRecord[fields.date.slug],
      )

      const list = next.get(row._id) ?? []
      list.push({
        channelId: row._id,
        messageId,
        dateValue,
        dateLabel,
      })
      next.set(row._id, list)
    }
  }

  for (const [, list] of next.entries()) {
    list.sort((a, b) => {
      if (!a.dateValue && !b.dateValue) return 0
      if (!a.dateValue) return 1
      if (!b.dateValue) return -1
      return new Date(a.dateValue).getTime() - new Date(b.dateValue).getTime()
    })
  }

  return next
}

/**
 * The channel messages in the submit format: each group field normalized,
 * with id, author and date filled when the message is new.
 */
function buildForumMessagesPayload(
  messagesValue: Array<WorkspaceRowShowResponse>,
  fields: ForumMessageFields,
  currentUserId: string,
): Array<RowFieldGroupItem> {
  return messagesValue.map((message) => {
    // `toGroupItem` is what separates the read from the submit: without it the native
    // `creator`/`updater`, which come back populated, would fall into the `default` of
    // `toGroupFieldValue` and be saved as "[object Object]"
    // on EVERY channel message on each reaction.
    const messageRecord: RowFieldGroupItem = toGroupItem(message)
    const payload: RowFieldGroupItem = {}
    for (const field of fields.all) {
      if (field.slug === fields.id?.slug) {
        const existingId = readRefId(messageRecord[field.slug])
        payload[field.slug] = existingId ?? uuid()
        continue
      }

      if (field.slug === fields.author?.slug) {
        const authorFallback: Array<string> = []
        if (currentUserId) authorFallback.push(currentUserId)
        const authorValue = messageRecord[field.slug] ?? authorFallback
        payload[field.slug] = toGroupFieldValue(field, authorValue)
        continue
      }

      if (field.slug === fields.date?.slug) {
        const dateValue = messageRecord[field.slug] ?? new Date().toISOString()
        payload[field.slug] = toGroupFieldValue(field, dateValue)
        continue
      }

      payload[field.slug] = toGroupFieldValue(field, messageRecord[field.slug])
    }
    return payload
  })
}

/**
 * Removes from "seen" what is no longer a pending mention. Returns the same object
 * when nothing changed, so the state does not render for nothing.
 */
function pruneSeenMentions(
  prev: SeenMentions,
  alertsByChannel: ReadonlyMap<string, ReadonlyArray<ForumMentionAlert>>,
): SeenMentions {
  const next: SeenMentions = {}
  let changed = false

  const channelIds = new Set([
    ...Object.keys(prev),
    ...Array.from(alertsByChannel.keys()),
  ])

  for (const channelId of channelIds) {
    const mentionSet = new Set(
      (alertsByChannel.get(channelId) ?? []).map((alert) => alert.messageId),
    )
    const prevIds = prev[channelId] ?? []
    const seenIds = prevIds.filter((id) => mentionSet.has(id))

    if (seenIds.length > 0) next[channelId] = seenIds

    if (
      seenIds.length !== prevIds.length ||
      seenIds.some((id, idx) => prevIds[idx] !== id)
    ) {
      changed = true
    }
  }

  if (!changed && Object.keys(next).length === Object.keys(prev).length) {
    return prev
  }
  return next
}

/**
 * The alerts as a string: same content, same key. `collectMentionAlerts`
 * returns a new `Map` on every call, and the view adjusts state during render
 * when the alerts change: comparing the `Map` itself never matched, and the
 * render looped (React #301, "Too many re-renders").
 */
function mentionAlertsSignature(
  alerts: Map<string, Array<ForumMentionAlert>>,
): string {
  return [...alerts]
    .map(([channelId, list]) =>
      channelId.concat(':', list.map((item) => item.messageId).join(',')),
    )
    .join('|')
}

/**
 * Per channel, the mention ids the person has not seen yet: the pending alerts minus
 * the ones in "seen". A channel with nothing unseen has no entry.
 */
function collectUnseenMentionIds(
  alertsByChannel: ReadonlyMap<string, ReadonlyArray<ForumMentionAlert>>,
  seen: SeenMentions,
): Record<string, Array<string>> {
  const unseenMentionIdsByChannel: Record<string, Array<string>> = {}

  for (const [channelId, alerts] of alertsByChannel.entries()) {
    const seenIds = new Set(seen[channelId] ?? [])
    const unseenIds = alerts
      .map((alert) => alert.messageId)
      .filter((messageId) => !seenIds.has(messageId))
    if (unseenIds.length > 0) unseenMentionIdsByChannel[channelId] = unseenIds
  }

  return unseenMentionIdsByChannel
}

/**
 * The badge count per channel. The server counts for every channel; the local count
 * only exists when the row brought the messages (privileged, or open channel) and
 * reacts right away to the click. Without the messages on the row -- the registered
 * user, with the group hidden on the listing -- the server number applies (FE-135).
 */
function countMentionsByRowId({
  rows,
  messagesField,
  unseenMentionIdsByChannel,
  serverCounts,
}: {
  readonly rows: ReadonlyArray<WorkspaceRowShowResponse>
  readonly messagesField: Pick<ForumGroupField, 'slug'> | undefined
  readonly unseenMentionIdsByChannel: Readonly<Record<string, Array<string>>>
  readonly serverCounts: Readonly<Record<string, number>>
}): Record<string, number> {
  const mentionCountByRowId: Record<string, number> = {}
  const loaded = new Set<string>()
  if (messagesField) {
    for (const row of rows) {
      if (isListValue(row[messagesField.slug])) loaded.add(row._id)
    }
  }

  for (const [channelId, count] of Object.entries(serverCounts)) {
    if (!loaded.has(channelId) && count > 0)
      mentionCountByRowId[channelId] = count
  }
  for (const [channelId, ids] of Object.entries(unseenMentionIdsByChannel)) {
    mentionCountByRowId[channelId] = ids.length
  }

  return mentionCountByRowId
}

/** The unseen alerts of the open channel, in the order of the unseen ids. */
function collectActiveChannelMentionAlerts({
  activeRowId,
  unseenMentionIdsByChannel,
  alertsByChannel,
}: {
  readonly activeRowId: string | null
  readonly unseenMentionIdsByChannel: Readonly<Record<string, Array<string>>>
  readonly alertsByChannel: ReadonlyMap<
    string,
    ReadonlyArray<ForumMentionAlert>
  >
}): Array<ForumMentionAlert> {
  if (!activeRowId) return []
  const unseenIds = unseenMentionIdsByChannel[activeRowId] ?? []
  if (unseenIds.length === 0) return []
  const alertMap = new Map(
    (alertsByChannel.get(activeRowId) ?? []).map((alert) => [
      alert.messageId,
      alert,
    ]),
  )
  return unseenIds
    .map((id) => alertMap.get(id))
    .filter((item): item is ForumMentionAlert => Boolean(item))
}

export {
  buildForumMessagesPayload,
  collectActiveChannelMentionAlerts,
  collectForumDocuments,
  collectMentionAlerts,
  collectUnseenMentionIds,
  countMentionsByRowId,
  mentionAlertsSignature,
  pruneSeenMentions,
  readForumMessages,
  readGroupValue,
  resolveForumMessageFields,
  type ForumMentionAlert,
  type ForumMessageFields,
  type SeenMentions,
}
