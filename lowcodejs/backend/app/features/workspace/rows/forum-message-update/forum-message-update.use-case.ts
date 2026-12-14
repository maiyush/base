import { RowValues } from '@lowcodejs/shared'
import { left } from '@lowcodejs/shared'
import type { Either, Row, RowFieldGroupItem } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowForumMessageBaseUseCase } from '#features/workspace/_shared.forum-message.base'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowForumMessageUpdatePayload } from '#features/workspace/rows/rows.validator'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableRepository } from '#repositories/table/table.repository'
import DomainEventsService from '#services/domain-events/domain-events.service'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Row>

@Service()
export default class WorkspaceRowForumMessageUpdateUseCase extends RowForumMessageBaseUseCase {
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
    payload: WorkspaceRowForumMessageUpdatePayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const loaded = await this.loadChannel(
        t,
        payload,
        HTTPException.Forbidden(
          t('row.forum_edit_denied'),
          'FORUM_CHANNEL_ACCESS_DENIED',
        ),
      )
      if (loaded.isLeft()) return left(loaded.value)
      const { table, config, row } = loaded.value

      const nextMessages = this.forumChannel.getMessages(
        row,
        config.messagesSlug,
      )
      const messageIndex = this.indexOfMessage(
        nextMessages,
        config,
        payload.messageId,
      )

      if (messageIndex < 0)
        return left(
          HTTPException.NotFound(
            t('row.forum_message_not_found'),
            'FORUM_MESSAGE_NOT_FOUND',
          ),
        )

      const currentMessage = nextMessages[messageIndex]
      const authorId = this.getMessageAuthorId(
        currentMessage?.[config.messageAuthorSlug],
      )

      if (authorId !== payload.actor.id)
        return left(
          HTTPException.Forbidden(
            t('row.forum_edit_author_only'),
            'FORUM_MESSAGE_AUTHOR_REQUIRED',
          ),
        )

      let nextText: string
      if (payload.text !== undefined) {
        nextText = payload.text
      } else {
        nextText = String(currentMessage?.[config.messageTextSlug] ?? '')
      }

      let nextAttachments: string[]
      if (payload.attachments !== undefined) {
        nextAttachments = payload.attachments.filter(Boolean)
      } else {
        nextAttachments = this.forumChannel.normalizeIdList(
          currentMessage?.[config.messageAttachmentsSlug],
        )
      }

      if (!this.hasMessageContent(nextText, nextAttachments))
        return left(
          HTTPException.BadRequest(
            t('row.forum_message_empty'),
            'FORUM_MESSAGE_EMPTY',
          ),
        )

      // Only the new attachment goes through the check: what was already on the message
      // was accepted when it was stored.
      const currentAttachments = new Set(
        this.forumChannel.normalizeIdList(
          currentMessage?.[config.messageAttachmentsSlug],
        ),
      )
      const addedAttachments = nextAttachments.filter(
        (id) => !currentAttachments.has(id),
      )
      if (!(await this.attachmentsExist(addedAttachments, payload.actor.id)))
        return left(
          HTTPException.BadRequest(
            t('row.forum_attachment_invalid'),
            'FORUM_ATTACHMENT_INVALID',
          ),
        )

      let nextMentions: string[]
      if (payload.mentions !== undefined) {
        nextMentions = this.channelMentions(
          row,
          config,
          payload.mentions.filter(Boolean),
        )
      } else {
        nextMentions = this.forumChannel.normalizeIdList(
          currentMessage?.[config.messageMentionsSlug],
        )
      }

      // Whoever was already notified: the previous mentions and what
      // `mencoes-notificadas` keeps (ids; the legacy value with e-mails does not
      // match any id and just stops counting).
      const alreadyNotified = new Set(
        this.forumChannel.normalizeIdList(
          currentMessage?.[config.messageMentionsSlug],
        ),
      )
      if (config.messageMentionNotifiedSlug) {
        for (const id of this.normalizeEmailList(
          currentMessage?.[config.messageMentionNotifiedSlug],
        ))
          alreadyNotified.add(id)
      }
      const newMentionIds = nextMentions.filter(
        (id) => id && id !== payload.actor.id && !alreadyNotified.has(id),
      )

      let nextReplyTo: string | null
      if (payload.replyTo !== undefined) {
        nextReplyTo = payload.replyTo
      } else {
        nextReplyTo = RowValues.textOrNull(
          currentMessage?.[config.messageReplySlug],
        )
      }

      const updatedMessage: RowFieldGroupItem = {
        ...currentMessage,
        [config.messageTextSlug]: nextText,
        [config.messageAttachmentsSlug]: nextAttachments,
        [config.messageMentionsSlug]: nextMentions,
        [config.messageReplySlug]: nextReplyTo,
      }
      if (config.messageMentionEmailsSlug) {
        updatedMessage[config.messageMentionEmailsSlug] = '[]'
      }
      if (config.messageMentionNotifiedSlug) {
        updatedMessage[config.messageMentionNotifiedSlug] =
          this.serializeStringList(
            Array.from(new Set([...alreadyNotified, ...newMentionIds])),
          )
      }
      nextMessages[messageIndex] = updatedMessage

      const persisted = await this.persistMessagesAndReturnRow(t, {
        table,
        rowId: payload._id,
        messagesSlug: config.messagesSlug,
        nextMessages,
        actor: rowSignals(payload),
      })
      if (persisted.isLeft()) return persisted

      // Same exit as the create: notifications leave by event (§4.12).
      await this.events.publish('forum.message.posted', {
        tableSlug: table.slug,
        tableName: table.name,
        rowId: payload._id,
        messageId: payload.messageId,
        channelName: this.channelName(row),
        messageText: nextText,
        actorUserId: payload.actor.id,
        mentionIds: newMentionIds,
        replyRecipientId: null,
      })

      return persisted
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > forum-message-update][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FORUM_MESSAGE_UPDATE_ERROR',
        ),
      )
    }
  }
}
