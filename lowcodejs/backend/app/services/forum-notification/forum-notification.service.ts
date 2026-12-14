import { RichText } from '@lowcodejs/shared'
import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { type Message, I18nText } from '#core/i18n'
import { UserRepository } from '#repositories/user/user.repository'
import type { DomainEventPayload } from '#services/domain-events/domain-events.service'
import DomainEventsService from '#services/domain-events/domain-events.service'
import I18nService from '#services/i18n/i18n.service'
import {
  MailQueueContract,
  type MailRecipient,
} from '#services/mail-queue/mail-queue.contract'
import NotificationService from '#services/notification/notification.service'
import { Env } from '#start/env'
type ForumMessagePosted = DomainEventPayload['forum.message.posted']

/** The notification body is a summary, not the whole message. */
const SNIPPET_LENGTH = 200

/**
 * The forum notifications: reply to a message and mention of a user.
 *
 * It left `forum-message.use-case.ts` — 1085 lines in which these four
 * routines were the part that is **not** about writing a message. It sits next to
 * `kanban-comment-mention/` and `row-member-notification/`, which are the same
 * subject: who notifies whom, and through which channel.
 *
 * The 200-character message cut and the HTML cleanup lived in three
 * copies, one per routine.
 */
@Service()
export default class ForumNotificationService {
  constructor(
    private readonly events: DomainEventsService,
    private readonly emailQueue: MailQueueContract,
    private readonly notificationService: NotificationService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Subscribes the mention e-mail, the mention notification and the reply
   * notification to `forum.message.posted`. Called once at boot: the message
   * is already saved when they run, so a failure is logged by the event bus
   * and never fails the route.
   */
  subscribe(): void {
    // One subscriber per channel: the bus runs each one in its own try, so a
    // queue outage does not cost the in-app notification, and vice versa.
    this.events.on('forum.message.posted', (payload) =>
      this.sendMentionEmail(payload),
    )
    this.events.on('forum.message.posted', (payload) =>
      this.notifyMentions(payload),
    )
    this.events.on('forum.message.posted', (payload) =>
      this.notifyReply(payload),
    )
  }

  /** Plain text, without HTML and without markdown, cut at the limit. */
  private snippet(
    messageText: string,
    options: { ellipsis?: boolean } = {},
  ): string {
    if (!messageText) return ''

    return RichText.excerpt(messageText, SNIPPET_LENGTH, options)
  }

  private routeAction(
    input: ForumMessagePosted,
    label: Message,
  ): { type: 'route'; href: string; label: Message } {
    return {
      type: 'route',
      href: `/tables/${input.tableSlug}?channelId=${input.rowId}&messageId=${input.messageId}`,
      label,
    }
  }

  /** The mentioned accounts, without the author and without repeating the e-mail. */
  private async mentionRecipients(
    input: ForumMessagePosted,
  ): Promise<MailRecipient[]> {
    const uniqueIds = Array.from(
      new Set(input.mentionIds.filter((id) => id && id !== input.actorUserId)),
    )
    if (uniqueIds.length === 0) return []

    const users = await this.users.listActiveViews(uniqueIds)

    const byEmail = new Map<string, MailRecipient>()
    for (const user of users) {
      const email = String(user.email ?? '')
        .trim()
        .toLowerCase()
      if (email)
        byEmail.set(email, { id: user._id, email, locale: user.locale })
    }
    return [...byEmail.values()]
  }

  private async sendMentionEmail(input: ForumMessagePosted): Promise<void> {
    const recipients = await this.mentionRecipients(input)
    if (recipients.length === 0) return

    const snippet = this.snippet(input.messageText, { ellipsis: true })

    // One send per language: each account reads in its own (`i18n.md` §3).
    const groups = Map.groupBy(recipients, (recipient) => recipient.locale)
    for (const [locale, group] of groups) {
      const t = this.i18n.translator(locale)
      const data: Record<string, string> = {}
      if (input.tableName) data[t('mail.notification_table')] = input.tableName
      if (input.channelName)
        data[t('mail.notification_channel')] = input.channelName
      if (snippet) data[t('mail.notification_message')] = snippet
      if (input.tableSlug) {
        data[t('mail.notification_open')] =
          Env.APP_CLIENT_URL + '/tables/' + input.tableSlug
      }

      await this.emailQueue.enqueue({
        template: 'notification',
        data: {
          title: t('mail.forum_mention_title'),
          message: t('mail.forum_mention_message'),
          data,
        },
        to: group.map((recipient) => recipient.email),
        recipientIds: group.map((recipient) => recipient.id),
        subject: t('mail.forum_mention_title'),
        locale,
      })
    }
  }

  /** Notificacao in-app de resposta. */
  private async notifyReply(input: ForumMessagePosted): Promise<void> {
    if (!input.replyRecipientId) return

    let title: Message = 'notification.forum_reply'
    if (input.channelName)
      title = {
        key: 'notification.forum_reply_in',
        params: { channel: input.channelName },
      }

    await this.notificationService.notify({
      userIds: [input.replyRecipientId],
      type: NOTIFICATION_TYPE.FORUM_MENTION,
      title,
      body: I18nText.untranslated(this.snippet(input.messageText)),
      action: this.routeAction(input, 'notification.open_reply'),
      source: {
        tableSlug: input.tableSlug,
        rowId: input.rowId,
        anchorId: input.messageId,
      },
      actorUserId: input.actorUserId,
    })
  }

  /** In-app mention notification, for several recipients. */
  private async notifyMentions(input: ForumMessagePosted): Promise<void> {
    let title: Message = 'notification.forum_mention'
    if (input.channelName) {
      title = {
        key: 'notification.forum_mention_in',
        params: { channel: input.channelName },
      }
    }

    await this.notificationService.notify({
      userIds: input.mentionIds,
      type: NOTIFICATION_TYPE.FORUM_MENTION,
      title,
      body: I18nText.untranslated(this.snippet(input.messageText)),
      action: this.routeAction(input, 'notification.open_message'),
      source: {
        tableSlug: input.tableSlug,
        rowId: input.rowId,
        anchorId: input.messageId,
      },
      actorUserId: input.actorUserId,
    })
  }
}
