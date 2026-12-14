import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { MailRecipient } from '#services/mail-queue/mail-queue.contract'

/**
 * Domain events: the core announces what happened, whoever cares subscribes.
 *
 * It exists because of a shape defect, not out of a taste for architecture. "Field left"
 * was a tail **the caller** needed to remember to run: five
 * `field/` use-cases called a plugin `deleteForField` by hand, and three
 * siblings that also remove fields (`field/group/trash`, `table/delete`,
 * `table/empty-trash`) forgot — the cascade-dropdown config kept
 * pointing to a field that no longer exists. Publishing closes the whole class:
 * whoever removes a field announces it, and does not need to know who listens.
 *
 * The map is **total** over the event name, so publishing an event that does not
 * exist (or subscribing with the wrong payload) breaks compilation.
 */
export type DomainEventPayload = {
  /**
   * A field left the table — deleted, trashed or removed from a group.
   * `fieldSlug` comes along because old config references a field by slug.
   */
  'field.removed': {
    readonly tableSlug: string
    readonly fieldId: string
    readonly fieldSlug: string
  }
  /**
   * The whole table left, with all its fields at once. It is not N times
   * `field.removed`: whoever subscribes cleans by table in a single query.
   */
  'table.removed': {
    readonly tableSlug: string
    readonly tableId: string
  }
  /**
   * A forum message was saved (posted or edited). `mentionIds` holds only the
   * accounts that were not notified yet; `replyRecipientId` is the author of
   * the replied message when they can still see the channel.
   */
  'forum.message.posted': {
    readonly tableSlug: string
    readonly tableName: string
    readonly rowId: string
    readonly messageId: string
    readonly channelName: string
    readonly messageText: string
    readonly actorUserId: string
    readonly mentionIds: ReadonlyArray<string>
    readonly replyRecipientId: string | null
  }
  /**
   * Accounts and groups were added to the member fields of a kanban or
   * calendar row. Groups are expanded to their members by the subscriber.
   */
  'row.members.added': {
    readonly tableSlug: string
    readonly tableName: string
    readonly isKanban: boolean
    readonly rowId: string
    readonly cardTitle: string
    readonly actorUserId: string
    readonly userIds: ReadonlyArray<string>
    readonly groupIds: ReadonlyArray<string>
  }
  /** Accounts were mentioned in a kanban card comment for the first time. */
  'row.comment.mentioned': {
    readonly tableSlug: string
    readonly tableName: string
    readonly rowId: string
    readonly cardTitle: string
    readonly commentText: string
    readonly actorUserId: string
    readonly recipientIds: ReadonlyArray<string>
    /** E-mail and language of each account: the notice goes out in its language. */
    readonly mailTo: ReadonlyArray<MailRecipient>
  }
}

export type DomainEventName = keyof DomainEventPayload

export type DomainEventSubscriber<TName extends DomainEventName> = (
  payload: DomainEventPayload[TName],
) => Promise<void>

/**
 * A subscriber stored with the payload widened to the union of all events.
 * It is a **method**, not a function property: that way the parameter is bivariant and the
 * narrow subscriber of one event goes into the list without `as`. The map key is
 * what guarantees only the right payload arrives — `on` and `publish` tie name and
 * payload to the same `TName`.
 */
type RegisteredSubscriber = {
  handle(payload: DomainEventPayload[DomainEventName]): Promise<void>
}

@Service()
export default class DomainEventsService {
  /**
   * The container is a singleton per process, so the registration made at boot holds
   * for every request. A subscriber does not leave: whoever subscribes is a loaded extension, and
   * a disabled extension is blocked by `ExtensionActiveMiddleware` on the route.
   */
  private readonly subscribers = new Map<
    DomainEventName,
    RegisteredSubscriber[]
  >()

  /** Registers a subscriber. Called at boot, once per subscriber. */
  on<TName extends DomainEventName>(
    event: TName,
    subscriber: DomainEventSubscriber<TName>,
  ): void {
    const current = this.subscribers.get(event) ?? []
    current.push({ handle: subscriber })
    this.subscribers.set(event, current)
  }

  /**
   * Announces. **Never throws**: a failing subscriber is logged and the others go on
   * — the field removal already happened, and bringing down the route because of a
   * plugin's cleanup would trade orphan data for a 500 error.
   */
  async publish<TName extends DomainEventName>(
    event: TName,
    payload: DomainEventPayload[TName],
  ): Promise<void> {
    // In series, not in `Promise.all`: the subscribers write to the same Mongo
    // (a transaction session does not accept parallelism), and one's failure cannot
    // cancel the others.
    for (const subscriber of this.subscribers.get(event) ?? []) {
      try {
        await subscriber.handle(payload)
      } catch (error) {
        // Side effects that tolerate loss (backend.md §4.12): the failure is
        // logged with the event name and the write that published it stands.
        logger.error({ err: error, event }, '[domain-events][subscriber-error]')
      }
    }
  }
}
