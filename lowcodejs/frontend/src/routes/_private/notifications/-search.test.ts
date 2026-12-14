import { describe, expect, it } from 'vitest'

import {
  NOTIFICATIONS_PER_PAGE,
  notificationListParams,
  validateNotificationsSearch,
} from './-search'

describe('validateNotificationsSearch', () => {
  it('reads the unread tab and the page', () => {
    expect(validateNotificationsSearch({ tab: 'unread', page: 3 })).toEqual({
      tab: 'unread',
      page: 3,
    })
  })

  it('drops an unknown tab', () => {
    expect(validateNotificationsSearch({ tab: 'all' }).tab).toBeUndefined()
  })
})

describe('notificationListParams', () => {
  it('starts on page 1 and filters unread only on the unread tab', () => {
    expect(notificationListParams({})).toEqual({
      page: 1,
      perPage: NOTIFICATIONS_PER_PAGE,
      unreadOnly: false,
    })
    expect(notificationListParams({ tab: 'unread', page: 2 })).toMatchObject({
      page: 2,
      unreadOnly: true,
    })
  })
})
