import { RowValues } from '@lowcodejs/shared'
import { RichText } from '@lowcodejs/shared'
import { left, right, FIELD_TYPE, TABLE_STYLE } from '@lowcodejs/shared'
import type {
  Either,
  Actor,
  Field,
  GroupConfiguration,
  Row,
  Table,
  Merge,
  RowFieldGroupItem,
  RowFormattableValue,
  RowViewerSignals,
} from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import type { StorageRepository } from '#repositories/storage/storage.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import type ForumChannelService from '#services/forum-channel/forum-channel.service'
import type { ForumChannelConfig } from '#services/forum-channel/forum-channel.service'
import type RowService from '#services/row/row.service'
import type RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import type RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

export type ForumMessageResponse = Either<HTTPException, Row>

export type ForumConfig = Merge<
  ForumChannelConfig,
  {
    messagesSlug: string
    messageIdSlug: string
    messageTextSlug: string
    messageAuthorSlug: string
    messageDateSlug: string
    messageAttachmentsSlug: string
    messageMentionsSlug: string
    messageMentionEmailsSlug: string | null
    messageMentionNotifiedSlug: string | null
    messageMentionSeenSlug: string | null
    messageReplySlug: string
    messageReactionsSlug: string
  }
>

/**
 * What the four forum message routes (create, edit, delete, mark
 * mention read) share: loading the channel, checking write access, reading and
 * rewriting the messages group and answering the row as the detail answers.
 * Each route is a subclass with its own `execute` and its own errors.
 *
 * The subclasses declare the constructor and call `super`: `fastify-decorators`
 * resolves through `design:paramtypes`, which is only emitted on the decorated class.
 */
export abstract class RowForumMessageBaseUseCase {
  constructor(
    protected readonly rowService: RowService,
    protected readonly secrecy: RowSecrecyService,
    protected readonly rowAccessGuard: RowAccessGuardService,
    protected readonly forumChannel: ForumChannelService,
    protected readonly tables: TableRepository,
    protected readonly storages: StorageRepository,
    protected readonly nestedProjection: RowNestedProjectionService,
  ) {}

  /**
   * What the four routes read before touching a message: the forum
   * table, the channel configuration, the channel row and the right to write
   * on it. `denied` comes ready from the caller, because the message changes per route.
   * `beforeRow` is the extra configuration refusal the route has, in the
   * same position where it already answered (before looking for the row).
   */
  protected async loadChannel(
    t: Translate,
    payload: {
      readonly slug: string
      readonly _id: string
      readonly actor: Actor
    },
    denied: HTTPException,
    beforeRow?: (config: ForumConfig) => HTTPException | null,
  ): Promise<
    Either<HTTPException, { table: Table; config: ForumConfig; row: Row }>
  > {
    const table = await this.tables.activeDetailBySlug(payload.slug)

    if (!table)
      return left(
        HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
      )
    if (table.style !== TABLE_STYLE.FORUM)
      return left(
        HTTPException.BadRequest(
          t('row.forum_table_required'),
          'FORUM_TABLE_REQUIRED',
        ),
      )

    const config = this.resolveForumConfig(table)

    if (!config)
      return left(
        HTTPException.BadRequest(
          t('row.forum_messages_field_not_found'),
          'FORUM_MESSAGES_FIELD_NOT_FOUND',
        ),
      )

    const refused = beforeRow?.(config)
    if (refused) return left(refused)

    // Read decision first: a private channel the actor is outside of (or a row the
    // guard hides) answers exactly as a missing one. `denied` (403) is only for a
    // channel the actor sees.
    const readable = await this.rowAccessGuard.findReadableRow({
      table,
      _id: payload._id,
      actorUserId: payload.actor.id,
    })

    if (readable.isLeft())
      return left(
        HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
      )
    const row = readable.value

    // The four paths end in a `findOneAndUpdate` over the channel row: the
    // guard's **write** decision is the one that holds, not the read one.
    const access = await this.rowAccessGuard.assertCanWrite({
      table,
      row,
      actorUserId: payload.actor.id,
      operation: 'update',
    })
    if (access.isLeft()) return left(denied)

    return right({ table, config, row })
  }

  private resolveForumConfig(table: Table): ForumConfig | null {
    // The three channel signals come out of the service: it is what the listing also
    // queries, and the private channel rule must have a single reading.
    const channel = this.forumChannel.resolveConfig(table)
    if (!channel) return null
    const messagesField = channel.messagesField

    const fallbackGroupFields: Array<Pick<Field, 'slug' | 'type'>> = [
      { slug: 'mensagem-id', type: FIELD_TYPE.TEXT_SHORT },
      { slug: 'texto', type: FIELD_TYPE.TEXT_LONG },
      { slug: 'autor', type: FIELD_TYPE.USER },
      { slug: 'data', type: FIELD_TYPE.DATE },
      { slug: 'anexos', type: FIELD_TYPE.FILE },
      { slug: 'mencoes', type: FIELD_TYPE.USER },
      { slug: 'mencoes-emails', type: FIELD_TYPE.TEXT_LONG },
      { slug: 'mencoes-notificadas', type: FIELD_TYPE.TEXT_LONG },
      { slug: 'mencoes-visualizadas', type: FIELD_TYPE.USER },
      { slug: 'resposta', type: FIELD_TYPE.TEXT_SHORT },
      { slug: 'reacoes', type: FIELD_TYPE.TEXT_LONG },
    ]

    const groupSlug = messagesField.group?.slug
    const group: GroupConfiguration | undefined = table.groups.find(
      (item) => item.slug === groupSlug,
    )
    const actualGroupFields: Field[] = group?.fields ?? []

    let groupFields: Array<Pick<Field, 'slug' | 'type'>>
    if (actualGroupFields.length > 0) {
      groupFields = actualGroupFields
    } else {
      groupFields = fallbackGroupFields
    }

    const findGroupField = (
      slug: string,
      type: (typeof FIELD_TYPE)[keyof typeof FIELD_TYPE],
    ): string | null => {
      return (
        groupFields.find((field) => field.slug === slug)?.slug ??
        groupFields.find((field) => field.type === type)?.slug ??
        null
      )
    }
    // An optional/internal field only counts if it exists in the group's real schema.
    const findActualGroupFieldBySlug = (slug: string): string | null =>
      actualGroupFields.find((field) => field.slug === slug)?.slug ?? null
    const getFieldSlug = (
      slug: string,
      type: (typeof FIELD_TYPE)[keyof typeof FIELD_TYPE],
    ): string => findGroupField(slug, type) ?? slug

    return {
      ...channel,
      messagesSlug: messagesField.slug,
      messageIdSlug: getFieldSlug('mensagem-id', FIELD_TYPE.TEXT_SHORT),
      messageTextSlug: getFieldSlug('texto', FIELD_TYPE.TEXT_LONG),
      messageAuthorSlug: getFieldSlug('autor', FIELD_TYPE.USER),
      messageDateSlug: getFieldSlug('data', FIELD_TYPE.DATE),
      messageAttachmentsSlug: getFieldSlug('anexos', FIELD_TYPE.FILE),
      messageMentionsSlug: getFieldSlug('mencoes', FIELD_TYPE.USER),
      messageMentionEmailsSlug: findActualGroupFieldBySlug('mencoes-emails'),
      messageMentionNotifiedSlug: findActualGroupFieldBySlug(
        'mencoes-notificadas',
      ),
      messageMentionSeenSlug: findActualGroupFieldBySlug(
        'mencoes-visualizadas',
      ),
      messageReplySlug: getFieldSlug('resposta', FIELD_TYPE.TEXT_SHORT),
      messageReactionsSlug: getFieldSlug('reacoes', FIELD_TYPE.TEXT_LONG),
    }
  }

  protected getMessageAuthorId(value: RowFormattableValue): string | null {
    const ids = this.forumChannel.normalizeIdList(value)
    return ids[0] ?? null
  }

  /** The channel name (`canal` field, text) that goes into the notification. */
  protected channelName(row: Row): string {
    return RowValues.text(row['canal'])
  }

  protected normalizeEmailList(value: RowFormattableValue): string[] {
    return RowValues.storedTexts(value)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  }

  protected findMessageAuthorId(
    messages: Array<RowFieldGroupItem>,
    config: ForumConfig,
    messageId: string,
  ): string | null {
    const message = messages[this.indexOfMessage(messages, config, messageId)]
    if (!message) return null
    return this.getMessageAuthorId(message[config.messageAuthorSlug])
  }

  /** The position of the message by its id, or -1. */
  protected indexOfMessage(
    messages: Array<RowFieldGroupItem>,
    config: ForumConfig,
    messageId: string,
  ): number {
    return messages.findIndex(
      (message) =>
        this.forumChannel.normalizeId(message?.[config.messageIdSlug]) ===
        messageId,
    )
  }

  protected hasMessageContent(text: string, attachments: string[]): boolean {
    // A message with markup only is empty: an empty Tiptap document, or a
    // legacy Markdown value with only `**` or `#`, has no plain text.
    return RichText.toPlainText(text).length > 0 || attachments.length > 0
  }

  protected serializeStringList(values: string[]): string {
    return JSON.stringify(
      values
        .map((value) =>
          String(value ?? '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    )
  }

  /** Mentions that stay: only whoever sees the channel (creator, member or open channel). */
  protected channelMentions(
    row: Row,
    config: ForumConfig,
    mentionIds: string[],
  ): string[] {
    return Array.from(new Set(mentionIds)).filter((id) =>
      this.forumChannel.allowsUser(row, config, id),
    )
  }

  /**
   * An attachment is a `Storage` id of the current plane (the collection is scoped) and outside
   * the trash. Accepting any string stored in the message a file of another
   * environment, which the signed URL hook would deliver to whoever reads the channel.
   */
  protected async attachmentsExist(
    ids: string[],
    actorUserId: string,
  ): Promise<boolean> {
    const unique = Array.from(new Set(ids))
    if (unique.length === 0) return true
    if (!unique.every((id) => ObjectId.isValid(id))) return false

    // Only the poster's own finished uploads, as the file-batch commit: any
    // Storage id of the workspace used to go in, and every read of the
    // channel handed back a signed download URL for someone else's file.
    const found = await this.storages.uploadedOwnedIds(unique, actorUserId)
    return found.size === unique.length
  }

  /**
   * The channel row as the other row writes answer: password masked
   * and hidden field (`detail` context) out of the response -- including inside
   * the messages, which are FIELD_GROUP items with their own binding, and the
   * related rows the populate embeds.
   */
  protected async respond(
    row: Row,
    table: Table,
    actor: RowViewerSignals,
  ): Promise<Row> {
    this.secrecy.maskRow(row, table)
    return this.nestedProjection.projectDetail(row, {
      table,
      userId: actor.actorUserId,
      isOwner: actor.isOwner,
      isAdministrator: actor.isAdministrator,
    })
  }

  protected async persistMessagesAndReturnRow(
    t: Translate,
    params: {
      table: Table
      rowId: string
      messagesSlug: string
      nextMessages: Array<RowFieldGroupItem>
      actor: RowViewerSignals
    },
  ): Promise<ForumMessageResponse> {
    const updatedRow = await this.rowService.findOneAndUpdate(
      params.table,
      { _id: params.rowId },
      { $set: { [params.messagesSlug]: params.nextMessages } },
    )

    if (!updatedRow)
      return left(
        HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND'),
      )

    // The single point of the four sites that answer a forum row: without this the
    // response carries the bcrypt hash of the PASSWORD field and the hidden field.
    return right(await this.respond(updatedRow, params.table, params.actor))
  }
}
