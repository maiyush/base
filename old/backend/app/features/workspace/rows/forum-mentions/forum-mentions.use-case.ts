import { RowValues } from '@lowcodejs/shared'
import { left, right, TABLE_STYLE } from '@lowcodejs/shared'
import type { Either, Row, Table, RowFormattableValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceRowForumMentionsPayload } from '#features/workspace/rows/rows.validator'
import { TableRepository } from '#repositories/table/table.repository'
import ForumChannelService from '#services/forum-channel/forum-channel.service'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

/** The user unread mentions, per channel (`_id` of the channel row). */
export type ForumUnreadMentions = { channels: Record<string, number> }

type Response = Either<HTTPException, ForumUnreadMentions>

type Payload = WorkspaceRowForumMentionsPayload

/**
 * The forum unread mentions counter, computed on the server.
 *
 * The client counted from `GET /rows/paginated`, but `mencoes`,
 * `mensagem-id` and the `mensagens` group come out hidden in the `list` context of the
 * template, and `mencoes-visualizadas` in all: for whoever is not privileged the
 * listing never brought the messages and the badge stayed at zero (FE-135). Here the
 * count reads the group directly and returns only numbers of the user themselves -- nothing of the
 * hidden content comes out.
 *
 * The channels are those the listing would show: the row-access-guard and the private
 * channel rule enter as a query fragment, as in `paginated`.
 */
@Service()
export default class WorkspaceRowForumMentionsUseCase {
  constructor(
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly forumChannel: ForumChannelService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table)
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      // A table that is not (or stopped being) a forum has no mention to count: it is a
      // count, and not a forum resource. With 400 here, switching the view
      // from Forum to List made the count refetch blow up on the screen
      // (VIEW-FORUM-01b).
      if (table.style !== TABLE_STYLE.FORUM) return right({ channels: {} })

      const channel = this.forumChannel.resolveConfig(table)
      if (!channel) return right({ channels: {} })

      const slots = this.mentionSlots(table, channel.messagesField.group?.slug)
      if (!slots) return right({ channels: {} })

      const rows = await this.rowService.findMany({
        table,
        rawFilters: {},
        skip: 0,
        // In the driver, `limit: 0` is "no limit": the count is over every channel.
        limit: 0,
        // The same channel cut as `GET /rows/paginated`.
        guardQuery: await this.rowAccessGuard.composeVisibleListQuery({
          table,
          actorUserId: payload.actor.id,
        }),
        fieldSlugs: [channel.messagesField.slug],
      })

      const channels: Record<string, number> = {}
      for (const row of rows) {
        const count = this.countUnread(
          row,
          channel.messagesField.slug,
          slots,
          payload.actor.id,
        )
        if (count > 0) channels[String(row._id)] = count
      }

      return right({ channels })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/rows > forum-mentions][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_FORUM_MENTIONS_ERROR',
        ),
      )
    }
  }

  /**
   * The messages group fields the count uses. Without `mencoes-visualizadas`
   * there is no way to know what was read, and the forum has no badge.
   */
  private mentionSlots(
    table: Table,
    groupSlug: string | undefined,
  ): { mentions: string; seen: string; author: string } | null {
    const group = table.groups?.find((item) => item?.slug === groupSlug)
    const slugs = new Set((group?.fields ?? []).map((field) => field.slug))
    if (!slugs.has('mencoes') || !slugs.has('mencoes-visualizadas')) return null
    return {
      mentions: 'mencoes',
      seen: 'mencoes-visualizadas',
      author: 'autor',
    }
  }

  private countUnread(
    row: Row,
    messagesSlug: string,
    slots: { mentions: string; seen: string; author: string },
    userId: string,
  ): number {
    // The same read as `forum-message`: an item that is not a record becomes empty.
    const messages = this.forumChannel.getMessages(row, messagesSlug)

    let count = 0
    for (const message of messages) {
      const mentioned = this.ids(message[slots.mentions]).includes(userId)
      if (!mentioned) continue
      // A self-mention is not a notice: the client already ignored it, and the
      // server badge counted the author's own message as unread.
      if (this.ids(message[slots.author]).includes(userId)) continue
      if (this.ids(message[slots.seen]).includes(userId)) continue
      count += 1
    }
    return count
  }

  /**
   * A list of users as ids: the value comes raw (string) or populated. Looser
   * than `ForumChannel.normalizeIdList` on purpose: a scalar does not count,
   * and changing it would change the count of legacy data.
   */
  private ids(value: RowFormattableValue): string[] {
    return RowValues.refIds(value)
  }
}
