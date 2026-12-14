import { describe, expect, it } from 'vitest'

import { TABLE_PERMISSION } from './entity'
import {
  buildFieldPermissions,
  buildVisibilityOverride,
  groupBinding,
  isFieldShownInContext,
  isFieldVisibleInContext,
  isMaster,
  isPrivileged,
  nobodyBinding,
  publicBinding,
  userSatisfiesBinding,
} from './permission'
import { makeField, makeGroup, makeUser } from './test-factories'

const master = makeGroup({ _id: 'g-master', slug: 'master' })
const admin = makeGroup({ _id: 'g-admin', slug: 'ADMINISTRATOR' })
const custom = makeGroup({
  _id: 'g-custom',
  slug: 'operadores',
  encompasses: ['g-admin'],
})
const registered = makeGroup({ _id: 'g-reg', slug: 'REGISTERED' })
const GROUPS = [master, admin, custom, registered]

const VIEW = new Set<string>([TABLE_PERMISSION.VIEW_FIELD])

describe('isPrivileged / isMaster', () => {
  it('reads the main group, the extra groups and the encompassed ones', () => {
    expect(isPrivileged(makeUser({ group: master }), GROUPS)).toBe(true)
    expect(
      isPrivileged(makeUser({ group: registered, groups: [admin] }), GROUPS),
    ).toBe(true)
    // Custom group that encompasses ADMINISTRATOR, slug only through the closure.
    expect(
      isPrivileged(
        makeUser({ group: makeGroup({ _id: 'g-custom', slug: 'x' }) }),
        GROUPS,
      ),
    ).toBe(true)
    expect(isPrivileged(makeUser({ group: registered }), GROUPS)).toBe(false)
    expect(isPrivileged(null, GROUPS)).toBe(false)
  })

  it('isMaster only accepts MASTER, case-insensitively', () => {
    expect(isMaster(makeUser({ group: master }), GROUPS)).toBe(true)
    expect(isMaster(makeUser({ group: admin }), GROUPS)).toBe(false)
  })
})

describe('userSatisfiesBinding', () => {
  const groups = new Set(['g-reg'])

  it('PUBLIC lets everyone in, NOBODY and a missing binding nobody', () => {
    expect(userSatisfiesBinding(publicBinding(), new Set())).toBe(true)
    expect(userSatisfiesBinding(nobodyBinding(), groups)).toBe(false)
    expect(userSatisfiesBinding(undefined, groups)).toBe(false)
  })

  it('GROUP needs the group in the closure', () => {
    expect(userSatisfiesBinding(groupBinding('g-reg'), groups)).toBe(true)
    expect(userSatisfiesBinding(groupBinding('g-admin'), groups)).toBe(false)
    expect(userSatisfiesBinding(groupBinding(null), groups)).toBe(false)
  })
})

describe('field visibility', () => {
  const byGroup = makeField({
    permissions: {
      list: groupBinding('g-reg'),
      form: nobodyBinding(),
      detail: publicBinding(),
    },
  })

  it('isFieldShownInContext is false only for NOBODY', () => {
    expect(isFieldShownInContext(byGroup, 'list')).toBe(true)
    expect(isFieldShownInContext(byGroup, 'form')).toBe(false)
  })

  it('no map at all counts as PUBLIC, like the server', () => {
    for (const permissions of [null, undefined]) {
      const field = makeField({ permissions })
      expect(isFieldShownInContext(field, 'list')).toBe(true)
      expect(
        isFieldVisibleInContext(field, 'form', new Set(), false, new Set()),
      ).toBe(true)
    }
  })

  it('a GROUP binding needs VIEW_FIELD and the group, unless privileged', () => {
    const member = new Set(['g-reg'])
    expect(isFieldVisibleInContext(byGroup, 'list', member, false, VIEW)).toBe(
      true,
    )
    expect(
      isFieldVisibleInContext(byGroup, 'list', member, false, new Set()),
    ).toBe(false)
    expect(
      isFieldVisibleInContext(byGroup, 'list', new Set(), false, VIEW),
    ).toBe(false)
    expect(
      isFieldVisibleInContext(byGroup, 'list', new Set(), true, new Set()),
    ).toBe(true)
  })

  it('NOBODY hides even from the privileged; PUBLIC shows to everyone', () => {
    expect(
      isFieldVisibleInContext(byGroup, 'form', new Set(), true, VIEW),
    ).toBe(false)
    expect(
      isFieldVisibleInContext(byGroup, 'detail', new Set(), false, new Set()),
    ).toBe(true)
  })
})

describe('buildVisibilityOverride', () => {
  it('keeps showInFilter a boolean', () => {
    expect(buildVisibilityOverride(makeField(), 'showInFilter', false)).toEqual(
      { showInFilter: false },
    )
  })

  it('turns list/form/detail into PUBLIC or NOBODY on top of the current map', () => {
    const field = makeField({
      permissions: buildFieldPermissions(true, false, true),
    })
    expect(buildVisibilityOverride(field, 'showInList', false)).toEqual({
      permissions: buildFieldPermissions(false, false, true),
    })
  })

  it('starts from all visible when the field has no map', () => {
    expect(
      buildVisibilityOverride(
        makeField({ permissions: undefined }),
        'showInDetail',
        false,
      ),
    ).toEqual({ permissions: buildFieldPermissions(true, true, false) })
  })
})
