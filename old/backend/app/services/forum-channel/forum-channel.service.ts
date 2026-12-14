import { FIELD_TYPE, TABLE_STYLE, RowValues } from '@lowcodejs/shared'
import type {
  Row,
  Table,
  QueryFilter,
  RowFieldGroupItem,
  RowFormattableValue,
  Field,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { ObjectIds } from '#repositories/shared/object-id'
import TypeGuardService from '#services/type-guard/type-guard.service'

/**
 * The three channel signals of a FORUM table. `messagesField` is the
 * `FIELD_GROUP` field of the messages itself; whoever builds the full forum
 * configuration starts from it.
 */
export type ForumChannelConfig = {
  readonly messagesField: Field
  /** USER field with the channel members, when it exists. */
  readonly channelMembersSlug: string | null
  /** Channel privacy DROPDOWN field, when it exists. */
  readonly channelPrivacySlug: string | null
}

/** The value stored in the privacy field when the channel is closed. */
const PRIVATE_VALUE = 'privado'

/**
 * `^\s*privado\s*$`, anchored on nothing else: it is the regex mirror of the
 * `String(...).trim().toLowerCase() === 'privado'` of `allowsUser`. Negated
 * with `$not`, it also matches the row where the field does not even exist — which is what
 * `?? ''` does on the JavaScript side.
 */
const PRIVATE_PATTERN = /^\s*privado\s*$/i

/**
 * The forum private channel rule, in a single place.
 *
 * It only existed on the **write** path (`forum-message.use-case`), so
 * `GET /tables/:slug/rows/paginated` returned every private channel with
 * `membros` and the whole `mensagens` group, and the client merely drew a
 * padlock on top. `allowsUser` and `listQuery` are the same rule in both
 * forms: an in-memory predicate and a Mongo query fragment.
 */
@Service()
export default class ForumChannelService {
  constructor(private readonly typeGuard: TypeGuardService) {}

  /**
   * `null` when the table has no messages field — that is, it is not a
   * forum and there is no channel to filter.
   */
  resolveConfig(table: Table): ForumChannelConfig | null {
    // The style gate lives here, not in each caller: `membros`,
    // `privacidade` and a FIELD_GROUP are slugs any table may have
    // by coincidence, and the channel filter cannot leak to them.
    if (table.style !== TABLE_STYLE.FORUM) return null

    const fields = table.fields ?? []

    const messagesField =
      fields.find((field) => field.slug === 'mensagens') ??
      fields.find((field) => field.type === FIELD_TYPE.FIELD_GROUP)

    if (!messagesField?.slug) return null

    const membersField = fields.find(
      (field) => field.slug === 'membros' && field.type === FIELD_TYPE.USER,
    )
    const privacyField = fields.find(
      (field) =>
        field.slug === 'privacidade' && field.type === FIELD_TYPE.DROPDOWN,
    )

    return {
      messagesField,
      channelMembersSlug: membersField?.slug ?? null,
      channelPrivacySlug: privacyField?.slug ?? null,
    }
  }

  /** Channel creator, non-private channel, or member of the private channel. */
  allowsUser(row: Row, config: ForumChannelConfig, userId?: string): boolean {
    const creatorId = this.normalizeId(row.creator)
    if (userId && creatorId === userId) return true

    if (!this.isPrivate(row, config)) return true

    if (!userId) return false
    if (!config.channelMembersSlug) return false

    return this.normalizeIdList(row[config.channelMembersSlug]).includes(userId)
  }

  /**
   * The query mirror of `allowsUser`. `null` when the table has no way to
   * declare a private channel (no privacy field nor members field), that is,
   * when there is nothing to restrict.
   */
  listQuery(config: ForumChannelConfig, userId?: string): QueryFilter | null {
    // Without a privacy field and without a members field there is no private channel to
    // hide: the table has no way to declare one.
    if (!config.channelPrivacySlug && !config.channelMembersSlug) return null

    const escapes: QueryFilter[] = []

    if (userId) escapes.push({ creator: userId })

    if (config.channelPrivacySlug) {
      escapes.push({ [config.channelPrivacySlug]: { $not: PRIVATE_PATTERN } })
    }

    if (config.channelMembersSlug && userId) {
      escapes.push({ [config.channelMembersSlug]: userId })
    }

    // A visitor on a table where every channel is private: no row passes.
    // `$or: []` is an error in Mongo, and "no fragment" would open everything.
    if (escapes.length === 0) return { _id: { $in: [] } }

    return { $or: escapes }
  }

  private isPrivate(row: Row, config: ForumChannelConfig): boolean {
    if (!config.channelPrivacySlug) {
      // Without a privacy field, the existence of `membros` is what declares the
      // channel closed — the same reading as the write path.
      return Boolean(config.channelMembersSlug)
    }

    // DROPDOWN may come as a list (multiple, or the Postgres driver wraps the
    // scalar): `String(["privado","publico"])` did not match and the channel opened.
    // Private if any checked option is "privado", as in `listQuery`.
    return RowValues.itemsOf(row[config.channelPrivacySlug]).some(
      (value) =>
        RowValues.textOrNull(value)?.trim().toLowerCase() === PRIVATE_VALUE,
    )
  }

  /**
   * The channel messages (items of the `messageSlug` FIELD_GROUP), copied;
   * an item that is not a record becomes an empty object.
   */
  getMessages(row: Row, messageSlug: string): RowFieldGroupItem[] {
    return RowValues.items(row[messageSlug]).map((message) => {
      if (this.typeGuard.isRecord(message)) {
        return { ...message }
      }
      return {}
    })
  }

  /**
   * The id of a reference (text, `ObjectId` or populated `{ _id }`), trimmed.
   * Strict on purpose: refuses "[object Object]" and empty text, which the core
   * `refId` would let through.
   */
  normalizeId(value: RowFormattableValue): string | null {
    const id = ObjectIds.idOfOrNull(value)?.trim()
    if (!id) return null
    return id
  }

  /** `normalizeId` over a list or scalar, without those that do not become an id. */
  normalizeIdList(value: RowFormattableValue): string[] {
    return RowValues.listOf(value)
      .map((item) => this.normalizeId(item))
      .filter((item): item is string => Boolean(item))
  }
}
