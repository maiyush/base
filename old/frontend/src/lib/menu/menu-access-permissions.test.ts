import { describe, expect, it } from 'vitest'

import { AREA_CAPABILITY } from '#/lib/entity'
import { makeGroup, makeUser } from '#/lib/test-factories'

import {
  canAccessArea,
  canAccessRoute,
  hasAreaCapability,
  workspaceHref,
} from './menu-access-permissions'

describe('menu access', () => {
  it('workspaceHref prefixes the workspace and leaves the installation plain', () => {
    expect(workspaceHref('vendas', '/tables')).toBe('/w/vendas/tables')
    expect(workspaceHref('a b', '/x')).toBe('/w/a%20b/x')
    expect(workspaceHref('', '/tables')).toBe('/tables')
  })

  it('canAccessRoute asks for the capability of the area, by segment prefix', () => {
    const caps = [AREA_CAPABILITY.MANAGE_USERS]
    expect(canAccessRoute(caps, '/users')).toBe(true)
    expect(canAccessRoute(caps, '/users/123')).toBe(true)
    expect(canAccessRoute(caps, '/usersx')).toBe(true)
    expect(canAccessRoute(caps, '/groups')).toBe(false)
    expect(canAccessRoute(undefined, '/tables')).toBe(true)
  })

  it('canAccessArea lets MASTER in before looking at the capability', () => {
    const master = makeUser({
      group: makeGroup({ slug: 'MASTER' }),
      capabilities: [],
    })
    const admin = makeUser({
      group: makeGroup({ slug: 'ADMINISTRATOR' }),
      capabilities: [AREA_CAPABILITY.MANAGE_USERS],
    })
    const area = AREA_CAPABILITY.MANAGE_WORKSPACE
    expect(canAccessArea(master, [], area)).toBe(true)
    expect(canAccessArea(admin, [], area)).toBe(false)
    expect(canAccessArea(admin, [], AREA_CAPABILITY.MANAGE_USERS)).toBe(true)
    expect(hasAreaCapability(undefined, area)).toBe(false)
  })
})
