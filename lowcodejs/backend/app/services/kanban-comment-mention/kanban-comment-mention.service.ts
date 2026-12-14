import { RichText } from '@lowcodejs/shared'
import { NOTIFICATION_TYPE, RowValues, TitleFields } from '@lowcodejs/shared'
import type {
  Row,
  RowFieldGroupItem,
  RowFieldItem,
  RowFieldValue,
  Table,
  RowWriteDocument,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { type Message, I18nText } from '#core/i18n'
import { UserRepository } from '#repositories/user/user.repository'
import type { DomainEventPayload } from '#services/domain-events/domain-events.service'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldService from '#services/field/field.service'
import I18nService from '#services/i18n/i18n.service'
import {
  MailQueueContract,
  type MailRecipient,
} from '#services/mail-queue/mail-queue.contract'
import NotificationService from '#services/notification/notification.service'
import RowReaderAudienceService from '#services/row-reader-audience/row-reader-audience.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { Env } from '#start/env'

export type NotifyMentionsParams = {
  readonly table: Table
  readonly row: Row
  readonly actorUserId: string
}

export type NotifyMentionsResult = {
  readonly changed: boolean
  readonly data?: RowWriteDocument
}

const MENTIONS_SLUG = 'mencoes'
const MENTIONS_NOTIFIED_SLUG = 'mencoes-notificadas'
const COMMENT_TEXT_SLUG = 'comentario'
const SNIPPET_LIMIT = 200

type CommentMentioned = DomainEventPayload['row.comment.mentioned']

@Service()
export default class KanbanCommentMentionService {
  // A group item read from the row: what is not an object becomes an empty item.
  private asRecord(value: RowFieldItem | Row): RowFieldGroupItem {
    const item: RowFieldGroupItem = {}
    if (!RowValues.isRowDocument(value)) return item
    for (const [key, entry] of Object.entries(value)) {
      item[key] = RowValues.toGroupItemValue(RowValues.toWriteValue(entry))
    }
    return item
  }

  private parseNotifiedList(input: RowFieldValue): string[] {
    if (RowValues.listOrNull(input)) return RowValues.textItems(input)
    const text = RowValues.filledText(input)
    if (text !== null) {
      try {
        const parsed: unknown = JSON.parse(text)
        return RowValues.textItems(parsed)
      } catch {
        // Legitimate: an unparsable list means nobody was notified yet.
        return []
      }
    }
    return []
  }

  private buildSnippet(rawText: string): string {
    return RichText.excerpt(rawText, SNIPPET_LIMIT, { ellipsis: true })
  }

  constructor(
    private readonly events: DomainEventsService,
    private readonly emailQueue: MailQueueContract,
    private readonly notificationService: NotificationService,
    private readonly field: FieldService,
    private readonly users: UserRepository,
    private readonly workspace: WorkspaceService,
    private readonly i18n: I18nService,
    private readonly audience: RowReaderAudienceService,
  ) {}

  /** Subscribes the e-mail and the notification to `row.comment.mentioned`. */
  subscribe(): void {
    // One subscriber per channel: a queue outage does not cost the in-app
    // notification, and vice versa.
    this.events.on('row.comment.mentioned', (payload) =>
      this.dispatchEmail(payload),
    )
    this.events.on('row.comment.mentioned', (payload) =>
      this.dispatchInAppNotification(payload),
    )
  }

  /**
   * Marks the new mentions of each comment as notified and publishes
   * `row.comment.mentioned`; the e-mail and the notification are sent by the
   * subscribers, so a failure there is logged and never fails the row write.
   */
  async notifyNewMentions(
    params: NotifyMentionsParams,
  ): Promise<NotifyMentionsResult> {
    const { table, row, actorUserId } = params

    const group = table.groups?.find(
      (g) =>
        g.fields.some((f) => f.slug === MENTIONS_SLUG) &&
        g.fields.some((f) => f.slug === MENTIONS_NOTIFIED_SLUG),
    )
    if (!group) return { changed: false }

    const items = RowValues.items(row[group.slug])
    if (items.length === 0) {
      return { changed: false }
    }

    // It was a hardcoded `f.slug === 'titulo'`: the card title ignored the
    // table configuration on every table whose field had another slug.
    const titleField = TitleFields.of(table)
    let cardTitle = ''
    if (titleField) {
      cardTitle = this.field.readString(row[titleField.slug])
    }

    let changed = false
    const updatedItems = await Promise.all(
      items.map((item): Promise<RowFieldGroupItem> => {
        return this.processItem({
          record: this.asRecord(item),
          table,
          row,
          actorUserId,
          cardTitle,
          markChanged: () => {
            changed = true
          },
        })
      }),
    )

    if (!changed) return { changed: false }
    return { changed: true, data: { [group.slug]: updatedItems } }
  }

  private async processItem(args: {
    record: RowFieldGroupItem
    table: NotifyMentionsParams['table']
    row: NotifyMentionsParams['row']
    actorUserId: string
    cardTitle: string
    markChanged: () => void
  }): Promise<RowFieldGroupItem> {
    const { record, table, row, actorUserId, cardTitle, markChanged } = args

    const mentions = this.field.toIdList(record[MENTIONS_SLUG])
    const notified = this.parseNotifiedList(record[MENTIONS_NOTIFIED_SLUG])
    const pending = mentions.filter(
      (id) => id.length > 0 && id !== actorUserId && !notified.includes(id),
    )
    if (pending.length === 0) return record

    // Inside an environment only its members get the e-mail. The write guard
    // (`rowWrite.foreignUsers`) only checks an **added** id: a mention
    // stored before it, or of someone who left the environment, stayed pending and
    // fired an e-mail outside -- and `mencoes-notificadas` said who exists.
    const members = await this.workspace.filterToCurrentPlane(pending)
    if (members.length === 0) return record

    const users = await this.users.listEnabledViews(members)
    const recipientIds: string[] = []
    const mailTo: MailRecipient[] = []
    for (const user of users) {
      // Who reads the card: VIEW_ROW and the row guard. Being a member of the
      // workspace was not enough (develop audit 2026-10-26).
      if (!(await this.audience.canRead(user, table, row))) continue
      const id = this.field.readString(user._id)
      const email = this.field.readString(user.email).trim().toLowerCase()
      if (id.length === 0) continue
      if (email.length === 0) continue
      recipientIds.push(id)
      mailTo.push({ id, email, locale: user.locale })
    }
    if (mailTo.length === 0) return record

    // The comment is saved with the row: e-mail and notification leave by
    // event, so a failure there is logged and never fails the write
    // (backend.md §4.12).
    await this.events.publish('row.comment.mentioned', {
      tableSlug: table.slug,
      tableName: table.name,
      rowId: this.field.readString(this.asRecord(row)._id),
      cardTitle,
      commentText: this.field.readString(record[COMMENT_TEXT_SLUG]),
      actorUserId,
      recipientIds,
      mailTo,
    })

    const newNotified = Array.from(new Set([...notified, ...recipientIds]))
    markChanged()
    return {
      ...record,
      [MENTIONS_NOTIFIED_SLUG]: JSON.stringify(newNotified),
    }
  }

  private async dispatchEmail(payload: CommentMentioned): Promise<void> {
    const snippet = this.buildSnippet(payload.commentText)

    // The queue sends and retries; the subscriber only enqueues. One send per
    // language: each account reads it in its own (`i18n.md` §3).
    const groups = Map.groupBy(payload.mailTo, (recipient) => recipient.locale)
    for (const [locale, group] of groups) {
      const t = this.i18n.translator(locale)
      const data: Record<string, string> = {}
      if (payload.tableName)
        data[t('mail.notification_table')] = payload.tableName
      if (payload.cardTitle)
        data[t('mail.notification_card')] = payload.cardTitle
      if (snippet) data[t('mail.notification_message')] = snippet
      data[t('mail.notification_open')] =
        `${Env.APP_CLIENT_URL}/tables/${payload.tableSlug}/rows/${payload.rowId}`

      await this.emailQueue.enqueue({
        template: 'notification',
        data: {
          title: t('mail.kanban_mention_title'),
          message: t('mail.kanban_mention_message'),
          data,
        },
        to: group.map((recipient) => recipient.email),
        recipientIds: group.map((recipient) => recipient.id),
        subject: t('mail.kanban_mention_title'),
        locale,
      })
    }
  }

  private async dispatchInAppNotification(
    payload: CommentMentioned,
  ): Promise<void> {
    if (payload.recipientIds.length === 0) return
    const snippet = this.buildSnippet(payload.commentText)
    let title: Message = 'notification.card_mention'
    if (payload.cardTitle) {
      title = {
        key: 'notification.card_mention_in',
        params: { title: payload.cardTitle },
      }
    }
    await this.notificationService.notify({
      userIds: payload.recipientIds,
      type: NOTIFICATION_TYPE.KANBAN_COMMENT_MENTION,
      title,
      body: I18nText.untranslated(snippet),
      action: {
        type: 'route',
        href: `/tables/${payload.tableSlug}?rowId=${payload.rowId}`,
        label: 'notification.open_card',
      },
      source: {
        tableSlug: payload.tableSlug,
        rowId: payload.rowId,
      },
      actorUserId: payload.actorUserId,
    })
  }
}
