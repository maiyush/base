import {
  type NOTIFICATION_TYPE,
  NOTIFICATION_EVENT,
  RowValues,
} from '@lowcodejs/shared'
import type {
  Notification,
  NotificationAction,
  NotificationSource,
  Merge,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { BASE_LOCALE } from '#core/i18n'
import type { Locale, Message, Translate } from '#core/i18n'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import { NotificationSocketContract } from '#services/notification-socket/notification-socket.contract'
import WorkspaceService from '#services/workspace/workspace.service'

/** The notification link, with the label still without a language. */
export type NotifyAction = Merge<
  Omit<NonNullable<NotificationAction>, 'label'>,
  { readonly label?: Message | null }
> | null

export type NotifyPayload = {
  readonly userIds: ReadonlyArray<string>
  readonly type: ValueOf<typeof NOTIFICATION_TYPE>
  /**
   * Title, body and label go by key: each recipient receives it in the
   * account language (`users.locale`, `i18n.md` §3). Text not born in the catalog
   * (the message excerpt, the script `notify.send`) goes in through `untranslated`.
   */
  readonly title: Message
  readonly body?: Message | null
  readonly action?: NotifyAction
  readonly source?: NotificationSource
  readonly actorUserId?: string | null
}

/**
 * Who receives a notification, and the push to whoever is online. No
 * contract (`solid.md` §2): no I/O of its own, the write goes through the
 * `NotificationRepository` and the push through the socket contract.
 *
 * `kanban-comment-mention/` and `row-member-notification/` inject this
 * service; aggregating them here would close the cycle Notification ->
 * Mention -> Notification, so the use-case injects them directly.
 */
@Service()
export default class NotificationService {
  constructor(
    private readonly notificationSocket: NotificationSocketContract,
    private readonly workspace: WorkspaceService,
    private readonly notifications: NotificationRepository,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  /** The language of each recipient; an account not found stays in pt-BR. */
  private async localesOf(
    recipients: ReadonlyArray<string>,
  ): Promise<Map<Locale, string[]>> {
    const localeById = new Map<string, Locale>()
    for (const user of await this.users.listEnabledViews(recipients)) {
      localeById.set(String(user._id), user.locale)
    }
    return Map.groupBy(recipients, (id) => localeById.get(id) ?? BASE_LOCALE)
  }

  private actionIn(
    t: Translate,
    action: NotifyAction | undefined,
  ): NotificationAction | undefined {
    if (!action) return action
    let label: string | null = null
    if (action.label) label = t(action.label)
    return { ...action, label }
  }

  /**
   * Writes one notification per user and emits `notification:created` on the
   * `/notifications` socket to the users online.
   *
   * - `actorUserId`, when given, leaves the recipients (no one notifies
   *   themselves).
   * - A failed write reaches the caller.
   */
  async notify(payload: NotifyPayload): Promise<Notification[]> {
    let recipients = Array.from(
      new Set(
        RowValues.textItems(payload.userIds).filter(
          (id) => id.length > 0 && id !== payload.actorUserId,
        ),
      ),
    )

    // Single source of deduplication and actor exclusion: the caller does not
    // redo the filter. An empty list does not cost the trip to the environment.
    if (recipients.length === 0) return []

    // The `userIds` arrive as they came, and one of them is user code: the
    // extension sandbox exposes `notify.send({ userIds })`. Inside an
    // environment only its members are legitimate recipients; the notification carries
    // title, body and link to a record from here.
    const memberIds = await this.workspace.currentPlaneMemberIds()
    if (memberIds) {
      const members = new Set(memberIds)
      recipients = recipients.filter((id) => members.has(id))
    }

    if (recipients.length === 0) return []

    // `notificationsEnabled` does not go in here: it is the **toast** preference
    // ("Notificacoes visuais" in the profile). Off, the notification stays in the
    // bell and in the list; what silences it is the frontend (product decision).

    // A failed insert reaches the caller: answering [] made a lost
    // notification look like "no recipient".
    const records: Notification[] = []
    for (const [locale, group] of await this.localesOf(recipients)) {
      const t = this.i18n.translator(locale)
      let body: string | null | undefined = undefined
      if (payload.body) body = t(payload.body)
      if (payload.body === null) body = null
      records.push(
        ...(await this.notifications.deliver({
          recipients: group,
          type: payload.type,
          title: t(payload.title),
          body,
          action: this.actionIn(t, payload.action),
          source: payload.source,
          actorUserId: payload.actorUserId,
        })),
      )
    }

    for (const notification of records) {
      this.notificationSocket.emitToUser(
        notification.userId,
        NOTIFICATION_EVENT.CREATED,
        notification,
      )
    }

    return records
  }
}
