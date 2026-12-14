import { ROLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type {
  UserGroupChangeContext,
  UserGroupCreateContext,
  UserGroupCreateInput,
  UserGroupProps,
} from './user-group.entity'
import { UserGroup } from './user-group.entity'

const FREE: UserGroupCreateContext = {
  slugTaken: false,
  unknownReference: null,
  encompassedSlugs: [],
}

const NO_REFERENCES: UserGroupChangeContext = {
  unknownReference: null,
  encompassedSlugs: [],
  hierarchy: new Map(),
}

function input(
  overrides: Partial<UserGroupCreateInput> = {},
): UserGroupCreateInput {
  return {
    id: 'g1',
    name: 'Vendas',
    slug: 'vendas',
    description: null,
    permissions: ['p1'],
    ...overrides,
  }
}

function stored(overrides: Partial<UserGroupProps> = {}): UserGroup {
  return UserGroup.restore({
    id: 'g1',
    name: 'Vendas',
    slug: 'vendas',
    description: null,
    permissions: ['p1'],
    encompasses: [],
    trashed: false,
    trashedAt: null,
    createdAt: null,
    updatedAt: null,
    ...overrides,
  })
}

describe('UserGroup.isSystemSlug', () => {
  it('recognizes a system slug in any case', () => {
    expect(UserGroup.isSystemSlug('MASTER')).toBe(true)
    expect(UserGroup.isSystemSlug('registered')).toBe(true)
    expect(UserGroup.isSystemSlug('vendas')).toBe(false)
  })
})

describe('UserGroup.create', () => {
  it('is born live, with the given permissions and hierarchy', () => {
    const created = UserGroup.create(input({ encompasses: ['g2'] }), FREE)

    expect(created.isRight()).toBe(true)
    if (created.isLeft()) return
    expect(created.value.snapshot()).toMatchObject({
      id: 'g1',
      slug: 'vendas',
      permissions: ['p1'],
      encompasses: ['g2'],
      trashed: false,
      trashedAt: null,
    })
  })

  it('refuses the slug of a system group, whatever the case', () => {
    const created = UserGroup.create(input({ slug: 'master' }), FREE)

    expect(created.value).toEqual({ code: 'USER_GROUP_SLUG_RESERVED' })
  })

  it('refuses a slug another group holds before anything else', () => {
    const created = UserGroup.create(input({ permissions: [] }), {
      ...FREE,
      slugTaken: true,
    })

    expect(created.value).toEqual({ code: 'USER_GROUP_SLUG_TAKEN' })
  })

  it('needs at least one permission', () => {
    const created = UserGroup.create(input({ permissions: [] }), FREE)

    expect(created.value).toEqual({ code: 'USER_GROUP_PERMISSIONS_REQUIRED' })
  })

  it('refuses a reference to a missing record, naming the list', () => {
    const created = UserGroup.create(input(), {
      ...FREE,
      unknownReference: 'encompasses',
    })

    expect(created.value).toEqual({
      code: 'USER_GROUP_REFERENCE_NOT_FOUND',
      field: 'encompasses',
    })
  })

  it('refuses to encompass a system group, naming the role', () => {
    const created = UserGroup.create(input({ encompasses: ['g9'] }), {
      ...FREE,
      encompassedSlugs: ['custom', 'administrator'],
    })

    expect(created.value).toEqual({
      code: 'USER_GROUP_ENCOMPASSES_SYSTEM',
      role: ROLE.ADMINISTRATOR,
    })
  })
})

describe('UserGroup.ensureEditable', () => {
  it('lets a custom group be edited', () => {
    expect(stored().ensureEditable().isRight()).toBe(true)
  })

  it('protects a system group', () => {
    expect(stored({ slug: ROLE.MANAGER }).ensureEditable().value).toEqual({
      code: 'USER_GROUP_SYSTEM_PROTECTED',
    })
  })
})

describe('UserGroup.ensureNotHeldBy', () => {
  it('refuses a group of the actor closure', () => {
    expect(stored().ensureNotHeldBy(new Set(['g1'])).value).toEqual({
      code: 'USER_GROUP_OWN_GROUP',
    })
  })

  it('lets a group outside the actor closure be edited', () => {
    expect(
      stored()
        .ensureNotHeldBy(new Set(['g2']))
        .isRight(),
    ).toBe(true)
  })

  it('does not ask the installation MASTER', () => {
    expect(stored().ensureNotHeldBy(null).isRight()).toBe(true)
  })
})

describe('UserGroup added references', () => {
  it('counts only the permissions the edit adds', () => {
    const group = stored({ permissions: ['p1', 'p2'] })
    expect(group.addedPermissions(['p1', 'p3'])).toEqual(['p3'])
    expect(group.addedPermissions(['p2'])).toEqual([])
  })

  it('counts only the groups the edit starts to encompass', () => {
    const group = stored({ encompasses: ['g2'] })
    expect(group.addedEncompasses(['g2', 'g3'])).toEqual(['g3'])
    expect(group.addedEncompasses([])).toEqual([])
  })
})

describe('UserGroup.ensureRemovable', () => {
  it('lets a custom group without members leave', () => {
    expect(stored().ensureRemovable({ hasMembers: false }).isRight()).toBe(true)
  })

  it('protects a system group before looking at members', () => {
    const removable = stored({ slug: ROLE.REGISTERED }).ensureRemovable({
      hasMembers: true,
    })

    expect(removable.value).toEqual({ code: 'USER_GROUP_SYSTEM_PROTECTED' })
  })

  it('keeps a group that has members', () => {
    expect(stored().ensureRemovable({ hasMembers: true }).value).toEqual({
      code: 'USER_GROUP_HAS_MEMBERS',
    })
  })
})

describe('UserGroup.ensureSlugFree', () => {
  it('lets the group back while the slug is free', () => {
    expect(stored().ensureSlugFree({ slugTaken: false }).isRight()).toBe(true)
  })

  it('refuses while a live group holds the slug', () => {
    expect(stored().ensureSlugFree({ slugTaken: true }).value).toEqual({
      code: 'USER_GROUP_SLUG_TAKEN',
    })
  })
})

describe('UserGroup.change', () => {
  it('replaces only the fields present', () => {
    const group = stored({ description: 'antes', encompasses: ['g2'] })

    const changed = group.change(
      { name: 'Comercial', permissions: ['p2', 'p3'] },
      NO_REFERENCES,
    )

    expect(changed.isRight()).toBe(true)
    expect(group.snapshot()).toMatchObject({
      name: 'Comercial',
      description: 'antes',
      permissions: ['p2', 'p3'],
      encompasses: ['g2'],
    })
  })

  it('clears the hierarchy with an empty list', () => {
    const group = stored({ encompasses: ['g2'] })

    group.change({ encompasses: [] }, NO_REFERENCES)

    expect(group.encompasses).toEqual([])
  })

  it('needs at least one permission when the list comes', () => {
    const group = stored()

    expect(group.change({ permissions: [] }, NO_REFERENCES).value).toEqual({
      code: 'USER_GROUP_PERMISSIONS_REQUIRED',
    })
    expect(group.permissions).toEqual(['p1'])
  })

  it('refuses a missing reference before the hierarchy rules', () => {
    const changed = stored().change(
      { encompasses: ['g1'] },
      { ...NO_REFERENCES, unknownReference: 'permissions' },
    )

    expect(changed.value).toEqual({
      code: 'USER_GROUP_REFERENCE_NOT_FOUND',
      field: 'permissions',
    })
  })

  it('refuses to encompass a system group', () => {
    const changed = stored().change(
      { encompasses: ['g9'] },
      { ...NO_REFERENCES, encompassedSlugs: [ROLE.MASTER] },
    )

    expect(changed.value).toEqual({
      code: 'USER_GROUP_ENCOMPASSES_SYSTEM',
      role: ROLE.MASTER,
    })
  })

  it('refuses to encompass itself', () => {
    expect(
      stored().change({ encompasses: ['g1'] }, NO_REFERENCES).value,
    ).toEqual({ code: 'USER_GROUP_SELF_REFERENCE' })
  })

  it('refuses an edge that closes a cycle', () => {
    const group = stored()

    const changed = group.change(
      { encompasses: ['g2'] },
      {
        ...NO_REFERENCES,
        hierarchy: new Map([
          ['g2', ['g3']],
          ['g3', ['g1']],
        ]),
      },
    )

    expect(changed.value).toEqual({ code: 'USER_GROUP_CYCLE' })
    expect(group.encompasses).toEqual([])
  })
})

describe('UserGroup.isReachedFrom', () => {
  const hierarchy = new Map([
    ['a', ['b']],
    ['b', ['c', 'a']],
    ['c', []],
  ])

  it('follows the edges transitively', () => {
    expect(stored({ id: 'c' }).isReachedFrom(['a'], hierarchy)).toBe(true)
  })

  it('answers false when no path leads to the group', () => {
    expect(stored({ id: 'd' }).isReachedFrom(['a'], hierarchy)).toBe(false)
  })

  it('counts a starting id that is the group itself', () => {
    expect(stored({ id: 'a' }).isReachedFrom(['a'], new Map())).toBe(true)
  })
})

describe('UserGroup trash', () => {
  it('goes to the trash at the given instant and comes back', () => {
    const group = stored()
    const at = new Date('2026-10-16T12:00:00Z')

    expect(group.sendToTrash(at).isRight()).toBe(true)
    expect(group.snapshot()).toMatchObject({ trashed: true, trashedAt: at })

    expect(group.restoreFromTrash().isRight()).toBe(true)
    expect(group.snapshot()).toMatchObject({ trashed: false, trashedAt: null })
  })

  it('refuses the trash twice, keeping the first instant', () => {
    const group = stored()
    const at = new Date('2026-10-16T12:00:00Z')
    group.sendToTrash(at)

    expect(group.sendToTrash(new Date()).value).toEqual({
      code: 'USER_GROUP_ALREADY_TRASHED',
    })
    expect(group.snapshot().trashedAt).toBe(at)
  })

  it('refuses restoring or purging a live group', () => {
    expect(stored().restoreFromTrash().value).toEqual({
      code: 'USER_GROUP_NOT_TRASHED',
    })
    expect(stored().ensurePurgeable().value).toEqual({
      code: 'USER_GROUP_NOT_TRASHED',
    })
  })
})
