import { left, right } from '@lowcodejs/shared'
import type { Either, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { RowForumMessageBaseUseCase } from '#features/workspace/_shared.forum-message.base'
import { rowSignals } from '#features/workspace/_shared.row-signals'
import type { WorkspaceRowForumMessageMentionReadPayload } from '#features/workspace/rows/rows.validator'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'

type Response = Either<HTTPException, Row>

@Service()
export default class WorkspaceRowForumMessageMentionReadUseCase extends RowForumMessageBaseUseCase {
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
    payload: WorkspaceRowForumMessageMentionReadPayload,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const loaded = await this.loadChannel(
        t,
        payload,
        HTTPException.Forbidden(
          t('row.forum_access_denied'),
          'FORUM_CHANNEL_ACCESS_DENIED',
        ),
        (config) => {
          if (config.messageMentionSeenSlug) return null
          return HTTPException.BadRequest(
            t('row.forum_mention_read_field_not_found'),
            'FORUM_MENTION_READ_FIELD_NOT_FOUND',
          )
        },
      )
      if (loaded.isLeft()) return left(loaded.value)
      const { table, config, row } = loaded.value
      // The guard above already refused the template without the field; the `if` only narrows.
      const seenSlug = config.messageMentionSeenSlug
      if (!seenSlug)
        return right(await this.respond(row, table, rowSignals(payload)))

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
      const mentionIds = this.forumChannel.normalizeIdList(
        currentMessage?.[config.messageMentionsSlug],
      )

      if (!mentionIds.includes(payload.actor.id)) {
        return left(
          HTTPException.NotFound(
            t('row.forum_mention_not_found'),
            'FORUM_MENTION_NOT_FOUND',
          ),
        )
      }

      const seenIds = this.forumChannel.normalizeIdList(
        currentMessage?.[seenSlug],
      )

      if (!seenIds.includes(payload.actor.id)) {
        nextMessages[messageIndex] = {
          ...currentMessage,
          [seenSlug]: [...seenIds, payload.actor.id],
        }
        return this.persistMessagesAndReturnRow(t, {
          table,
          rowId: payload._id,
          messagesSlug: config.messagesSlug,
          nextMessages,
          actor: rowSignals(payload),
        })
      }

      return right(await this.respond(row, table, rowSignals(payload)))
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > forum-message-mention-read][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FORUM_MESSAGE_MENTION_READ_ERROR',
        ),
      )
    }
  }
}
