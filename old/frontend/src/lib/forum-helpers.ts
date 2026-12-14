import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import type { ReactionEntry } from './row-read'
import { toggleItem } from './selection'

/**
 * Turns `userId`'s `emoji` reaction on or off, without touching the received list.
 *
 * The list comes from the memoized messages the screen is drawing; reassigning
 * `existing.users` there changed React state behind its back, and the message
 * showed as reacted before the server responded, and stayed that way when it
 * refused.
 */
export function toggleReaction(
  entries: Array<ReactionEntry>,
  emoji: string,
  userId: string,
): Array<ReactionEntry> {
  const existing = entries.find((entry) => entry.emoji === emoji)
  if (!existing) return [...entries, { emoji, users: [userId] }]

  return entries.map((entry): ReactionEntry => {
    if (entry !== existing) return entry
    return { ...entry, users: toggleItem(entry.users, userId) }
  })
}

export function serializeReactions(entries: Array<ReactionEntry>): string {
  return JSON.stringify(entries)
}

/**
 * The list with the active channel in its polling version (`rowQueryOptions`).
 * The list and the channel are fetched in separate cycles: the list may have been
 * fetched before a message was sent and arrive after the channel refresh,
 * and without this it put the channel back in the old state until the next cycle. The channel
 * only loses to the list row when it has a newer `updatedAt`.
 */
export function withActiveChannel(
  rows: Array<WorkspaceRowShowResponse>,
  channel: WorkspaceRowShowResponse | undefined,
): Array<WorkspaceRowShowResponse> {
  if (!channel) return rows
  return rows.map((row) => {
    if (row._id !== channel._id) return row
    if (
      row.updatedAt &&
      channel.updatedAt &&
      Date.parse(row.updatedAt) > Date.parse(channel.updatedAt)
    ) {
      return row
    }
    return channel
  })
}
