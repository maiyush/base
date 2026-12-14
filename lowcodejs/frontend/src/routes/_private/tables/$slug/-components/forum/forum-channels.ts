import { FIELD_TYPE, TABLE_PROFILE } from '#/lib/entity'
import { getFieldBySlug, getFirstFieldByType } from '#/lib/kanban-helpers'
import type { FieldOfType } from '#/lib/row-read'
import { readFirst, readRefId, readRefIds, readText } from '#/lib/row-read'
import { textOf } from '#/lib/text-of'
import type {
  RowPayload,
  TableMember,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import type { ForumChannelValues } from './forum-channel-dialog'

/** The forum table fields, each one by the template slug or by the type. */
type ForumChannelFields = {
  readonly channel: WorkspaceFieldShowResponse | undefined
  readonly description: WorkspaceFieldShowResponse | undefined
  readonly privacy: FieldOfType<typeof FIELD_TYPE.DROPDOWN> | undefined
  readonly members: FieldOfType<typeof FIELD_TYPE.USER> | undefined
  readonly messages: WorkspaceFieldShowResponse | undefined
}

/** Who may open and who may change a channel. */
type ForumChannelAccess = {
  readonly canAccessChannel: (row: WorkspaceRowShowResponse) => boolean
  readonly canManageChannel: (row: WorkspaceRowShowResponse) => boolean
}

function resolveForumChannelFields(
  headers: Array<WorkspaceFieldShowResponse>,
): ForumChannelFields {
  return {
    channel:
      getFieldBySlug(headers, 'canal', FIELD_TYPE.TEXT_SHORT) ||
      getFieldBySlug(headers, 'titulo', FIELD_TYPE.TEXT_SHORT) ||
      getFirstFieldByType(headers, FIELD_TYPE.TEXT_SHORT),
    description:
      getFieldBySlug(headers, 'descricao', FIELD_TYPE.TEXT_LONG) ||
      getFirstFieldByType(headers, FIELD_TYPE.TEXT_LONG),
    privacy: getFieldBySlug(headers, 'privacidade', FIELD_TYPE.DROPDOWN),
    members: getFieldBySlug(headers, 'membros', FIELD_TYPE.USER),
    messages:
      getFieldBySlug(headers, 'mensagens', FIELD_TYPE.FIELD_GROUP) ||
      getFirstFieldByType(headers, FIELD_TYPE.FIELD_GROUP),
  }
}

/**
 * Channel access: the creator always gets in; a public channel, everyone; a
 * private channel, only the members. Only the creator manages it.
 */
function createForumChannelAccess(
  fields: ForumChannelFields,
  currentUserId: string,
): ForumChannelAccess {
  const isCreatorOfChannel = (row: WorkspaceRowShowResponse): boolean => {
    if (!currentUserId) return false
    return readRefId(row.creator) === currentUserId
  }

  const isMemberOfChannel = (row: WorkspaceRowShowResponse): boolean => {
    if (!currentUserId) return false
    if (!fields.members) return true
    const memberIds = readRefIds(row[fields.members.slug])
    return memberIds.includes(currentUserId)
  }

  const isPrivateChannel = (row: WorkspaceRowShowResponse): boolean => {
    if (fields.privacy) {
      const value = readFirst(row[fields.privacy.slug])
      return (
        textOf(value ?? '')
          .trim()
          .toLowerCase() === 'privado'
      )
    }
    return Boolean(fields.members)
  }

  return {
    canAccessChannel(row: WorkspaceRowShowResponse): boolean {
      if (isCreatorOfChannel(row)) return true
      if (!isPrivateChannel(row)) return true
      return isMemberOfChannel(row)
    },
    canManageChannel: isCreatorOfChannel,
  }
}

/** Whoever is the table owner or administrator creates channels. */
function canAddForumChannel(
  table: WorkspaceTableShowResponse,
  currentUserId: string,
): boolean {
  if (!currentUserId) return false
  const ownerId = readRefId(table.owner)
  if (ownerId && ownerId === currentUserId) return true
  const adminIds = table.members
    .filter(
      (member: TableMember) =>
        member.profile === TABLE_PROFILE.OWNER ||
        member.profile === TABLE_PROFILE.ADMIN,
    )
    .map((member: TableMember) => member.user)
  if (ownerId) adminIds.push(ownerId)
  return adminIds.includes(currentUserId)
}

function readChannelLabel(
  row: WorkspaceRowShowResponse,
  fields: ForumChannelFields,
): string {
  if (fields.channel && row[fields.channel.slug] !== undefined) {
    return textOf(row[fields.channel.slug] ?? '')
  }
  return readText(row['canal']) ?? readText(row['titulo']) ?? ''
}

function readChannelDescription(
  row: WorkspaceRowShowResponse,
  fields: ForumChannelFields,
): string {
  if (fields.description) {
    const description = readText(row[fields.description.slug])
    if (description !== null) return description
  }
  return readText(row['descricao']) ?? ''
}

// Creating only saves a filled description; editing also saves an empty one, which
// is what erases the previous description.
function buildChannelPayload(
  value: ForumChannelValues,
  fields: ForumChannelFields,
  labelField: WorkspaceFieldShowResponse,
  keepEmptyDescription: boolean,
): RowPayload {
  const description = value.description.trim()
  const payload: RowPayload = {
    [labelField.slug]: value.label.trim(),
  }
  if (fields.description && (description || keepEmptyDescription)) {
    payload[fields.description.slug] = description
  }
  if (fields.privacy) {
    let privacyValue = 'publico'
    if (value.privacy === 'privado') privacyValue = 'privado'
    payload[fields.privacy.slug] = [privacyValue]
  }
  if (fields.members && value.privacy === 'privado') {
    payload[fields.members.slug] = Array.from(
      new Set(value.members.filter(Boolean)),
    )
  }
  return payload
}

export {
  buildChannelPayload,
  canAddForumChannel,
  createForumChannelAccess,
  readChannelDescription,
  readChannelLabel,
  resolveForumChannelFields,
  type ForumChannelFields,
}
