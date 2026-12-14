import { PERMISSION_TARGET, FieldPresets } from '@lowcodejs/shared'
import type { Field, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { UserFactory } from '#database/factories/user.factory'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import MenuService from '#services/menu/menu.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'

/**
 * AUTHZ-05: an absent binding meant **visible**, in the menu and in the field.
 *
 * It was the same default-open of the row guard, one floor up. `menu.visibility`
 * is `nullable().optional()` in the validator and `default: null` in the schema, and
 * `field.permissions` is a per-context map: an item created without choosing
 * visibility, and a context that never had a binding stored, showed up for
 * everyone without anyone having decided that.
 *
 * Absence now hides. Whoever wants public says PUBLIC.
 */

/**
 * A common actor: exists, is not privileged, has no group nor capability.
 *
 * What remains throws on purpose: `bindingAllows` is synchronous and touches none
 * of these methods, and a stub that returned a value would hide the day it
 * started touching them.
 */
class FakeAuthority implements Pick<
  UserGroupAuthorityService,
  keyof UserGroupAuthorityService
> {
  async resolveUserGroupIds(): Promise<Set<string>> {
    return new Set<string>()
  }

  async resolveCapabilities(): Promise<Set<string>> {
    return new Set<string>()
  }

  async resolveInstallationCapabilities(): Promise<Set<string>> {
    return new Set<string>()
  }

  async capabilitiesOfGroups(): Promise<Set<string>> {
    return new Set<string>()
  }

  async isPrivileged(): Promise<boolean> {
    return false
  }

  async grantsBeyondActor(): Promise<boolean> {
    throw new Error('não usado neste spec')
  }

  async hasInstallationAuthority(): Promise<boolean> {
    throw new Error('não usado neste spec')
  }

  async directGroupIdsOf(): Promise<string[]> {
    throw new Error('não usado neste spec')
  }

  async resolveGroupSlugs(): Promise<Set<string>> {
    throw new Error('não usado neste spec')
  }

  async isMaster(): Promise<boolean> {
    throw new Error('não usado neste spec')
  }

  async hasInstallationMaster(): Promise<boolean> {
    throw new Error('não usado neste spec')
  }

  async shouldHideMaster(): Promise<boolean> {
    throw new Error('não usado neste spec')
  }

  async canActOn(): Promise<never> {
    throw new Error('não usado neste spec')
  }

  async enterWorkspace(): Promise<never> {
    throw new Error('não usado neste spec')
  }
}

/** The accounts: every id answers the actor of the spec. */
const fakeUsers = {
  findActiveView: async (): Promise<User | null> => actor(),
}

function actor(): User {
  return UserFactory.makeUser({ _id: 'user-1' })
}

/**
 * A dependency the case does not reach: the menu never queries an extension
 * nor a table. `provide` accepts the empty object without `as`.
 */
const unusedMenuDeps = {}

/**
 * The services come out of the container (`configureServiceTest`, docs/Testing.md), with
 * each dependency swapped for the contract token.
 */
const permission = configureServiceTest({
  service: PermissionService,
  mocks: [
    provide(UserGroupAuthorityService, new FakeAuthority()),
    provide(TableRepository, unusedMenuDeps),
    provide(UserRepository, unusedMenuDeps),
  ],
})

const menu = configureServiceTest({
  service: MenuService,
  mocks: [
    provide(PermissionService, permission),
    provide(ExtensionStateService, unusedMenuDeps),
    provide(TableRepository, unusedMenuDeps),
    provide(ExtensionRepository, unusedMenuDeps),
    provide(SlugService, unusedMenuDeps),
    provide(UserRepository, fakeUsers),
    provide(UserGroupAuthorityService, new FakeAuthority()),
  ],
})

/** The spec actor: no group at all, no privilege. */
const noGroups = new Set<string>()

describe('menu: an absent binding no longer means visible', () => {
  it('hides the item without a binding', () => {
    expect(menu.bindingAllows(null, noGroups)).toBe(false)
    expect(menu.bindingAllows(undefined, noGroups)).toBe(false)
  })

  it('keeps visible the item marked as PUBLIC', () => {
    expect(
      menu.bindingAllows(
        { kind: PERMISSION_TARGET.PUBLIC, group: null },
        noGroups,
      ),
    ).toBe(true)
  })

  it('keeps the GROUP rule: only whoever has the group in the closure', () => {
    const binding = {
      kind: PERMISSION_TARGET.GROUP,
      group: 'grupo-a',
    }

    expect(menu.bindingAllows(binding, new Set(['grupo-a']))).toBe(true)
    expect(menu.bindingAllows(binding, new Set(['grupo-b']))).toBe(false)
  })
})

function fieldWith(overrides: Partial<Field>): Field {
  return FieldFactory.makeField({
    _id: `field-${overrides.slug}`,
    slug: 'campo',
    native: false,
    permissions: null,
    ...overrides,
  })
}

const fieldVisibility = configureServiceTest({
  service: FieldVisibilityService,
  mocks: [
    provide(UserGroupAuthorityService, new FakeAuthority()),
    provide(PermissionService, permission),
    provide(UserRepository, fakeUsers),
  ],
})

describe('field: an absent binding no longer means visible', () => {
  it('hides the field without a binding in the context', async () => {
    // A stored map, but without the `list` context (old document in the database: the
    // type requires all three, the data does not). The key leaves at runtime, without
    // lying about the type.
    const withoutList = FieldPresets.permissions(true, true, true)
    Reflect.deleteProperty(withoutList, 'list')
    const hidden = await fieldVisibility.hiddenSlugs({
      fields: [fieldWith({ slug: 'sem-binding', permissions: withoutList })],
      context: 'list',
      userId: 'user-1',
      isOwner: false,
      isAdministrator: false,
    })

    expect(hidden.has('sem-binding')).toBe(true)
  })

  it('a field with no map at all (permissions null) counts as PUBLIC (F-023)', async () => {
    const hidden = await fieldVisibility.hiddenSlugs({
      fields: [fieldWith({ slug: 'sem-mapa', permissions: null })],
      context: 'list',
      userId: 'user-1',
      isOwner: false,
      isAdministrator: false,
    })

    expect(hidden.has('sem-mapa')).toBe(false)
  })

  it('keeps visible the field marked as PUBLIC', async () => {
    const hidden = await fieldVisibility.hiddenSlugs({
      fields: [
        fieldWith({
          slug: 'publico',
          permissions: FieldPresets.permissions(true, true, true),
        }),
      ],
      context: 'list',
      userId: 'user-1',
      isOwner: false,
      isAdministrator: false,
    })

    expect(hidden.has('publico')).toBe(false)
  })

  it('does not hide a native field, not even for the table owner', async () => {
    const nativeValue = await fieldVisibility.hiddenSlugs({
      fields: [fieldWith({ slug: 'created-at', native: true })],
      context: 'list',
      userId: 'user-1',
      isOwner: false,
      isAdministrator: false,
    })
    expect(nativeValue.size).toBe(0)

    const owner = await fieldVisibility.hiddenSlugs({
      fields: [fieldWith({ slug: 'sem-binding' })],
      context: 'list',
      userId: 'user-1',
      isOwner: true,
      isAdministrator: false,
    })
    expect(owner.size).toBe(0)
  })
})
