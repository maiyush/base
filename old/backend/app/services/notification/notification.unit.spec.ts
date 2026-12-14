import { NOTIFICATION_EVENT, NOTIFICATION_TYPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { type Locale, I18nText } from '#core/i18n'
import { NotificationMemoryRepository } from '#repositories/notification/notification.memory.repository'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import { UserRepository } from '#repositories/user/user.repository'
import NotificationService from '#services/notification/notification.service'
import { NotificationSocketContract } from '#services/notification-socket/notification-socket.contract'
import { NotificationSocketFake } from '#services/notification-socket/notification-socket.fake'
import WorkspaceService from '#services/workspace/workspace.service'
import { provide } from '#tests/di-fixtures'

/** The account language of each test user; the rest read pt-BR. */
const LOCALE_BY_USER: Readonly<Record<string, Locale>> = { bia: 'en' }

/** The database down at the moment of the write. */
class UnreachableNotificationRepository extends NotificationMemoryRepository {
  override async deliver(): Promise<never> {
    throw new Error('mongo down')
  }
}

function build(options: {
  readonly notifications: NotificationRepository
  readonly members: string[] | null
  readonly socket?: NotificationSocketFake
}): NotificationService {
  return configureServiceTest({
    service: NotificationService,
    mocks: [
      provide(
        NotificationSocketContract,
        options.socket ?? new NotificationSocketFake(),
      ),
      provide(WorkspaceService, {
        currentPlaneMemberIds: async (): Promise<string[] | null> =>
          options.members,
      }),
      provide(NotificationRepository, options.notifications),
      provide(UserRepository, {
        listEnabledViews: async (
          ids: ReadonlyArray<string>,
        ): Promise<Array<{ _id: string; locale: Locale }>> =>
          ids.map((id) => ({ _id: id, locale: LOCALE_BY_USER[id] ?? 'pt-BR' })),
      }),
    ],
  })
}

describe('notification > notify', () => {
  it('writes one notification per member recipient, without the actor, and pushes each', async () => {
    const notifications = new NotificationMemoryRepository()
    const socket = new NotificationSocketFake()
    const service = build({
      notifications,
      socket,
      members: ['ana', 'bia', 'ator'],
    })

    const created = await service.notify({
      userIds: ['ana', 'ana', '', 'ator', 'bia', 'de-fora'],
      type: NOTIFICATION_TYPE.FORUM_MENTION,
      title: I18nText.untranslated('Mencionado'),
      actorUserId: 'ator',
    })

    expect(created.map((item) => item.userId)).toEqual(['ana', 'bia'])
    for (const item of created)
      expect(await notifications.detail(item._id)).toMatchObject({
        title: 'Mencionado',
        type: NOTIFICATION_TYPE.FORUM_MENTION,
        actorUserId: 'ator',
        body: null,
        read: false,
      })
    expect(socket.pushed).toEqual(
      created.map((item) => ({
        userId: item.userId,
        event: NOTIFICATION_EVENT.CREATED,
        payload: item,
      })),
    )
  })

  it('writes each recipient in the language of their account', async () => {
    const notifications = new NotificationMemoryRepository()
    const service = build({ notifications, members: null })

    const created = await service.notify({
      userIds: ['ana', 'bia'],
      type: NOTIFICATION_TYPE.ROW_MEMBER_ASSIGNED,
      title: 'notification.open_card',
      action: { type: 'route', href: '/x', label: 'notification.open_card' },
    })

    const byUser = new Map(created.map((item) => [item.userId, item]))
    expect(byUser.get('ana')).toMatchObject({
      title: 'Abrir card',
      action: { label: 'Abrir card' },
    })
    expect(byUser.get('bia')).toMatchObject({
      title: 'Open card',
      action: { label: 'Open card' },
    })
  })

  it('outside a workspace plane keeps every recipient', async () => {
    const notifications = new NotificationMemoryRepository()
    const service = build({ notifications, members: null })

    const created = await service.notify({
      userIds: ['ana', 'bia'],
      type: NOTIFICATION_TYPE.GENERIC,
      title: I18nText.untranslated('Aviso'),
    })

    expect(created).toHaveLength(2)
  })

  it('writes nothing when no recipient is left', async () => {
    const notifications = new NotificationMemoryRepository()
    const service = build({ notifications, members: ['ana'] })

    const created = await service.notify({
      userIds: ['ator', 'de-fora'],
      type: NOTIFICATION_TYPE.GENERIC,
      title: I18nText.untranslated('Aviso'),
      actorUserId: 'ator',
    })

    expect(created).toEqual([])
    expect(
      await notifications.countOwned({ userId: 'de-fora', unreadOnly: false }),
    ).toBe(0)
  })

  /**
   * `notify` logged a failed insert and answered `[]`, the same answer as "no
   * recipient": the caller could not tell a lost notification from none.
   */
  it('rejects when the write fails', async () => {
    const service = build({
      notifications: new UnreachableNotificationRepository(),
      members: null,
    })

    await expect(
      service.notify({
        userIds: ['destinatario'],
        type: NOTIFICATION_TYPE.FORUM_MENTION,
        title: I18nText.untranslated('Mencionado'),
      }),
    ).rejects.toThrow('mongo down')
  })
})
