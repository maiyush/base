import { randomUUID } from 'node:crypto'

import { left } from '@lowcodejs/shared'
import type { Either, Row, RowFieldGroupItem } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowForumMessageBaseUseCase } from '#features/workspace/_shared.forum-message.base'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowForumMessageCreatePayload } from '#features/workspace/rows/rows.validator'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import DomainEventsService from '#services/domain-events/domain-events.service'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Row>

@Service()
export default class WorkspaceRowForumMessageCreateUseCase extends RowForumMessageBaseUseCase {
  // An explicit constructor: `fastify-decorators` resolves the dependencies through
  // `design:paramtypes`, which is only emitted on the decorated class.
  constructor(
    rowService: RowService,
    secrecy: RowSecrecyService,
    rowAccessGuard: RowAccessGuardService,
    forumChannel: ForumChannelService,
    tables: TableRepository,
    storages: StorageRepository,
    nestedProjection: RowNestedProjectionService,
    private readonly events: DomainEventsService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {
    super(
      rowService,
      secrecy,
      rowAccessGuard,
      forumChannel,
      tables,
      storages,
      nestedProjection,
    )
  }

  async execute(
    payload: WorkspaceRowForumMessageCreatePayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const loaded = await this.loadChannel(
        t,
        payload,
        HTTPException.Forbidden(
          t('row.forum_post_denied'),
          'FORUM_CHANNEL_ACCESS_DENIED',
        ),
      )
      if (loaded.isLeft()) return left(loaded.value)
      const { table, config, row } = loaded.value

      const text = payload.text ?? ''
      const attachments = (payload.attachments ?? []).filter(Boolean)

      if (!this.hasMessageContent(text, attachments))
        return left(
          HTTPException.BadRequest(
            t('row.forum_message_empty'),
            'FORUM_MESSAGE_EMPTY',
          ),
        )

      if (!(await this.attachmentsExist(attachments, payload.actor.id)))
        return left(
          HTTPException.BadRequest(
            t('row.forum_attachment_invalid'),
            'FORUM_ATTACHMENT_INVALID',
          ),
        )

      const requestedMentions = (payload.mentions ?? []).filter(Boolean)
      // Mentioning whoever does not see the private channel sent the message text
      // by email and notification outside the channel.
      const mentions = this.channelMentions(row, config, requestedMentions)
      const replyTo = payload.replyTo ?? null
      const messageId = randomUUID()
      const nextMessages = this.forumChannel.getMessages(
        row,
        config.messagesSlug,
      )

      let replyAuthorId: string | null = null
      if (replyTo) {
        replyAuthorId = this.findMessageAuthorId(nextMessages, config, replyTo)
      }

      const newMessage: RowFieldGroupItem = {
        [config.messageIdSlug]: messageId,
        [config.messageTextSlug]: text,
        [config.messageAuthorSlug]: [payload.actor.id],
        [config.messageDateSlug]: this.date.now().toISOString(),
        [config.messageAttachmentsSlug]: attachments,
        [config.messageMentionsSlug]: mentions,
        [config.messageReplySlug]: replyTo,
        [config.messageReactionsSlug]: '[]',
      }
      // The e-mail of the mentioned ones no longer goes to the message: the group is read
      // by everyone in the channel. `mencoes-notificadas` keeps ids.
      if (config.messageMentionEmailsSlug) {
        newMessage[config.messageMentionEmailsSlug] = '[]'
      }
      if (config.messageMentionNotifiedSlug) {
        newMessage[config.messageMentionNotifiedSlug] =
          this.serializeStringList(
            mentions.filter((id) => id !== payload.actor.id),
          )
      }
      if (config.messageMentionSeenSlug) {
        newMessage[config.messageMentionSeenSlug] = []
      }
      nextMessages.push(newMessage)

      // Stores before notifying: a write failure cannot leave a notification
      // and an e-mail of a message that does not exist.
      const persisted = await this.persistMessagesAndReturnRow(t, {
        table,
        rowId: payload._id,
        messagesSlug: config.messagesSlug,
        nextMessages,
        actor: rowSignals(payload),
      })
      if (persisted.isLeft()) return persisted

      // The message is saved: the notifications are side effects that
      // tolerate loss, so they leave by event and a failure there is logged
      // instead of turning this write into a 500 (backend.md §4.12).
      let replyRecipientId: string | null = null
      if (
        replyAuthorId &&
        replyAuthorId !== payload.actor.id &&
        this.forumChannel.allowsUser(row, config, replyAuthorId)
      )
        replyRecipientId = replyAuthorId
      await this.events.publish('forum.message.posted', {
        tableSlug: table.slug,
        tableName: table.name,
        rowId: payload._id,
        messageId,
        channelName: this.channelName(row),
        messageText: text,
        actorUserId: payload.actor.id,
        mentionIds: mentions,
        replyRecipientId,
      })

      return persisted
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > forum-message-create][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FORUM_MESSAGE_CREATE_ERROR',
        ),
      )
    }
  }
}
