import {
  FIELD_TYPE,
  NOTIFICATION_TYPE,
  TABLE_STYLE,
  TitleFields,
} from '@lowcodejs/shared'
import type { Field, ValueOf, Row, Table } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Message } from '#core/i18n'
import { TenantScope } from '#core/tenant-scope'
import { UserRepository } from '#repositories/user/user.repository'
import type { DomainEventPayload } from '#services/domain-events/domain-events.service'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldService from '#services/field/field.service'
import NotificationService from '#services/notification/notification.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

export type NotifyRowMembersParams = {
  readonly table: Table
  readonly previousRow: Row | null
  readonly nextRow: Row
  readonly actorUserId: string
}

/**
 * TOTAL map over `TABLE_STYLE`: a new style breaks compilation here instead
 * of being born without notification by omission from the `Set`.
 *
 * GANTT stays `false` deliberately -- it is today's behavior, and the style
 * has no assignee UI yet. Turning it on is swapping the value.
 */
const NOTIFIES_ROW_MEMBERS = {
  [TABLE_STYLE.KANBAN]: true,
  [TABLE_STYLE.CALENDAR]: true,

  [TABLE_STYLE.LIST]: false,
  [TABLE_STYLE.GALLERY]: false,
  [TABLE_STYLE.DOCUMENT]: false,
  [TABLE_STYLE.CARD]: false,
  [TABLE_STYLE.MOSAIC]: false,
  [TABLE_STYLE.FORUM]: false,
  [TABLE_STYLE.GANTT]: false,
  [TABLE_STYLE.FILES]: false,
} as const satisfies Record<ValueOf<typeof TABLE_STYLE>, boolean>

// The field types that designate an assignee of a row. TOTAL map over
// `FIELD_TYPE` for the same reason.
const IS_MEMBER_FIELD = {
  [FIELD_TYPE.USER]: true,
  [FIELD_TYPE.USER_GROUP]: true,

  [FIELD_TYPE.TEXT_SHORT]: false,
  [FIELD_TYPE.TEXT_LONG]: false,
  [FIELD_TYPE.DROPDOWN]: false,
  [FIELD_TYPE.CATEGORY]: false,
  [FIELD_TYPE.DATE]: false,
  [FIELD_TYPE.RELATIONSHIP]: false,
  [FIELD_TYPE.FILE]: false,
  [FIELD_TYPE.FIELD_GROUP]: false,
  [FIELD_TYPE.REACTION]: false,
  [FIELD_TYPE.EVALUATION]: false,
  [FIELD_TYPE.HTML_CONTENT]: false,

  // NATIVE
  [FIELD_TYPE.CREATOR]: false,
  [FIELD_TYPE.UPDATER]: false,
  [FIELD_TYPE.IDENTIFIER]: false,
  [FIELD_TYPE.CREATED_AT]: false,
  [FIELD_TYPE.UPDATED_AT]: false,
  [FIELD_TYPE.TRASHED_AT]: false,
  [FIELD_TYPE.STATUS]: false,
} as const satisfies Record<ValueOf<typeof FIELD_TYPE>, boolean>

@Service()
export default class RowMemberNotificationService {
  constructor(
    private readonly events: DomainEventsService,
    private readonly notificationService: NotificationService,
    private readonly field: FieldService,
    private readonly users: UserRepository,
    private readonly workspaceLookup: WorkspaceLookupService,
  ) {}

  /** Subscribes the delivery to `row.members.added`. Called once at boot. */
  subscribe(): void {
    this.events.on('row.members.added', (payload) => this.deliver(payload))
  }

  /**
   * The users that belong to any of the groups, by **direct** link.
   *
   * The link comes from the current environment **membership**, not from
   * `user.group`/`user.groups`. A `USER_GROUP` field keeps a group id of the
   * row plan, which is always an environment; the account only references an installation
   * group (see the invariant note in `services/workspace/`). Matching the
   * two only worked while `POST /users` wrote a scoped id on the account —
   * a coincidence, and it goes away along with the defect. `WorkspaceMember.groups`
   * is where the account↔environment-group association actually lives.
   *
   * On purpose without the `encompasses[]` closure: encompassing a group inherits its
   * permissions, not the responsibility for a row. Expanding here would make a
   * card assigned to "Suporte" notify every MASTER of the environment.
   */
  private async membersOfGroups(
    groupIds: ReadonlyArray<string>,
  ): Promise<string[]> {
    if (groupIds.length === 0) return []

    // A row only exists inside an environment (migration 37 took `tables` and
    // `fields` there), so there is no installation branch to keep here.
    const workspaceId = TenantScope.currentWorkspaceId()
    if (!workspaceId) return []

    const memberIds = await this.workspaceLookup.memberIdsInGroups(
      workspaceId,
      [...groupIds],
    )
    if (memberIds.length === 0) return []

    // Being a member is not enough: a deactivated or trashed account does not receive.
    const users = await this.users.listEnabledViews(memberIds)

    return users.map((user) => String(user._id))
  }

  /**
   * Compares the row before/after and fires a `ROW_MEMBER_ASSIGNED` notification to
   * the users that were added to USER-type fields of the table.
   *
   * Only applies to tables with KANBAN or CALENDAR style. For other styles
   * it is a no-op; add new styles here when it makes sense to notify.
   *
   * Publishes `row.members.added`; the notification itself is written by the
   * subscriber, so a failure there is logged and never fails the row write.
   */
  async notifyNewMembers(params: NotifyRowMembersParams): Promise<void> {
    const { table, previousRow, nextRow, actorUserId } = params
    if (!NOTIFIES_ROW_MEMBERS[table.style]) return

    // USER names the person; USER_GROUP names the area, and whoever answers for it
    // are the group members. Without the second, assigning a card to "Suporte" did not
    // warn anyone.
    const memberFields: Field[] = (table.fields ?? []).filter(
      (field) =>
        IS_MEMBER_FIELD[field.type] &&
        field.native !== true &&
        Boolean(field.slug),
    )
    if (memberFields.length === 0) return

    const aggregatedNewIds = new Set<string>()
    const newGroupIds = new Set<string>()

    for (const field of memberFields) {
      let before = new Set<string>()
      if (previousRow) {
        before = new Set(this.field.toIdList(previousRow[field.slug]))
      }
      const after = this.field.toIdList(nextRow[field.slug])
      for (const id of after) {
        if (before.has(id)) continue
        if (field.type === FIELD_TYPE.USER_GROUP) {
          newGroupIds.add(id)
          continue
        }
        if (id !== actorUserId) aggregatedNewIds.add(id)
      }
    }

    if (aggregatedNewIds.size === 0 && newGroupIds.size === 0) return

    // `layoutFields.title` keeps the field **id**, not the slug: the comparison
    // that lived here (`f.slug === table.layoutFields?.title`) never matched, and
    // the title always fell to the fixed slug `'titulo'` -- every member notification
    // came out with an empty `cardTitle` on a table whose field was not called that.
    const titleField = TitleFields.of(table)
    let cardTitle = ''
    if (titleField) cardTitle = this.field.readString(nextRow[titleField.slug])

    // The row is saved: the group lookup and the insert leave by event, so a
    // failure there is logged instead of failing the write (backend.md §4.12).
    await this.events.publish('row.members.added', {
      tableSlug: table.slug,
      tableName: table.name,
      isKanban: table.style === TABLE_STYLE.KANBAN,
      rowId: this.field.readString(nextRow._id),
      cardTitle,
      actorUserId,
      userIds: Array.from(aggregatedNewIds),
      groupIds: Array.from(newGroupIds),
    })
  }

  private async deliver(
    payload: DomainEventPayload['row.members.added'],
  ): Promise<void> {
    const { isKanban, cardTitle, actorUserId, rowId } = payload
    const aggregatedNewIds = new Set(payload.userIds)
    for (const userId of await this.membersOfGroups(payload.groupIds)) {
      if (userId !== actorUserId) aggregatedNewIds.add(userId)
    }

    if (aggregatedNewIds.size === 0) return

    let baseTitle: Message = 'notification.event_assigned'
    if (cardTitle)
      baseTitle = {
        key: 'notification.event_assigned_named',
        params: { title: cardTitle },
      }
    let body: Message = {
      key: 'notification.in_calendar',
      params: { table: payload.tableName },
    }
    let actionLabel: Message = 'notification.open_event'
    if (isKanban) {
      baseTitle = 'notification.card_assigned'
      if (cardTitle)
        baseTitle = {
          key: 'notification.card_assigned_named',
          params: { title: cardTitle },
        }
      body = {
        key: 'notification.in_board',
        params: { table: payload.tableName },
      }
      actionLabel = 'notification.open_card'
    }

    await this.notificationService.notify({
      userIds: Array.from(aggregatedNewIds),
      type: NOTIFICATION_TYPE.ROW_MEMBER_ASSIGNED,
      title: baseTitle,
      body,
      action: {
        type: 'route',
        href: `/tables/${payload.tableSlug}?rowId=${rowId}`,
        label: actionLabel,
      },
      source: {
        tableSlug: payload.tableSlug,
        rowId,
      },
      actorUserId,
    })
  }
}
