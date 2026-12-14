import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { NotificationCreateInput } from './notification.entity'
import { Notification } from './notification.entity'

const AT = new Date('2026-10-16T12:00:00Z')

function born(overrides: Partial<NotificationCreateInput> = {}): Notification {
  return Notification.create({
    id: 'notification-1',
    userId: 'user-1',
    type: NOTIFICATION_TYPE.GENERIC,
    title: 'Aviso',
    ...overrides,
  })
}

describe('Notification.create', () => {
  it('is born unread and live, with null defaults', () => {
    expect(born().snapshot()).toMatchObject({
      id: 'notification-1',
      userId: 'user-1',
      type: NOTIFICATION_TYPE.GENERIC,
      title: 'Aviso',
      body: null,
      action: null,
      source: null,
      actorUserId: null,
      read: false,
      readAt: null,
      trashed: false,
      trashedAt: null,
    })
  })

  it('keeps the body, link, source and actor it is given', () => {
    const state = born({
      body: 'Corpo',
      action: { type: 'route', href: '/tables/x' },
      source: { tableSlug: 'x', rowId: 'r1' },
      actorUserId: 'user-2',
    }).snapshot()

    expect(state).toMatchObject({
      body: 'Corpo',
      action: { type: 'route', href: '/tables/x' },
      source: { tableSlug: 'x', rowId: 'r1' },
      actorUserId: 'user-2',
    })
  })
})

describe('Notification.markAsRead', () => {
  it('marks it read at the given instant', () => {
    const notification = born()

    notification.markAsRead(AT)

    expect(notification.snapshot()).toMatchObject({ read: true, readAt: AT })
  })

  it('reading again moves the instant to the last reading', () => {
    const notification = born()
    notification.markAsRead(new Date('2026-01-01T00:00:00Z'))

    notification.markAsRead(AT)

    expect(notification.snapshot().readAt).toEqual(AT)
  })
})

describe('Notification.sendToTrash', () => {
  it('sends it to the trash at the given instant, read state untouched', () => {
    const notification = born()

    notification.sendToTrash(AT)

    expect(notification.snapshot()).toMatchObject({
      trashed: true,
      trashedAt: AT,
      read: false,
    })
  })
})

describe('Notification.restore', () => {
  it('rehydrates the stored state as it is', () => {
    const state = { ...born().snapshot(), read: true, readAt: AT }

    expect(Notification.restore(state).snapshot()).toEqual(state)
  })
})
