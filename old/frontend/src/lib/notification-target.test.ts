import { describe, expect, it } from 'vitest'

import { resolveNotificationDestination } from './notification-target'

describe('resolveNotificationDestination', () => {
  it('splits an app route into path and search', () => {
    expect(
      resolveNotificationDestination({
        type: 'route',
        href: '/tables/clients?rowId=42',
      }),
    ).toEqual({
      type: 'route',
      path: '/tables/clients',
      search: { rowId: '42' },
    })
  })

  it('keeps a safe external url', () => {
    expect(
      resolveNotificationDestination({
        type: 'url',
        href: 'https://example.com/a',
      }),
    ).toEqual({ type: 'url', href: 'https://example.com/a' })
  })

  it('refuses an unsafe scheme on both branches', () => {
    for (const type of ['route', 'url'] as const) {
      expect(
        resolveNotificationDestination({ type, href: 'javascript:alert(1)' }),
      ).toBeNull()
      expect(
        resolveNotificationDestination({ type, href: 'data:text/html,x' }),
      ).toBeNull()
    }
  })

  it('refuses a route that leaves the app', () => {
    for (const href of [
      'https://evil.tld/login',
      '//evil.tld/login',
      '/\\evil.tld',
      'tables/relative',
    ]) {
      expect(resolveNotificationDestination({ type: 'route', href })).toBeNull()
    }
  })

  it('has no destination without an href', () => {
    expect(resolveNotificationDestination(null)).toBeNull()
    expect(
      resolveNotificationDestination({ type: 'route', href: '' }),
    ).toBeNull()
  })
})
