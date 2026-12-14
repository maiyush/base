import { ROLE } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import type {
  UserGroupStores,
  UserGroupWorld,
} from '#tests/user-group-fixtures'
import {
  ACTOR_ID,
  seedPermissions,
  seedSystemGroup,
  seedTrashedGroup,
  userGroupServiceFor,
} from '#tests/user-group-fixtures'

import AdministratorUserGroupShowUseCase from './show.use-case'

function setup(world: UserGroupWorld = {}): Merge<
  UserGroupStores,
  {
    readonly useCase: AdministratorUserGroupShowUseCase
  }
> {
  const stores = memoryStores()
  return {
    ...stores,
    useCase: new AdministratorUserGroupShowUseCase(
      stores.groups,
      userGroupServiceFor(stores, world),
      new I18nService(),
    ),
  }
}

describe('user-groups > show', () => {
  it('opens a trashed group with its permissions loaded', async () => {
    const { catalog, groups, useCase } = setup()
    const ids = await seedPermissions(catalog, ['VIEW_TABLE'])
    const group = await seedTrashedGroup(groups, {
      permissions: [...ids.values()],
    })

    const result = await useCase.execute({
      _id: group.id,
      actor: actorOf(ACTOR_ID),
    })

    expect(result.value).toMatchObject({
      _id: group.id,
      trashed: true,
      permissions: [{ slug: 'VIEW_TABLE' }],
    })
  })

  it('answers 404 for a missing group', async () => {
    const { useCase } = setup()

    expect(
      (await useCase.execute({ _id: 'missing', actor: actorOf(ACTOR_ID) }))
        .value,
    ).toMatchObject({ status: 404, code: 'USER_GROUP_NOT_FOUND' })
  })

  it('hides MASTER from a non-MASTER with the same 404', async () => {
    const { groups, useCase } = setup()
    const id = await seedSystemGroup(groups, ROLE.MASTER)

    expect(
      (await useCase.execute({ _id: id, actor: actorOf(ACTOR_ID) })).value,
    ).toMatchObject({ status: 404, code: 'USER_GROUP_NOT_FOUND' })
  })

  it('shows MASTER to a MASTER', async () => {
    const { groups, useCase } = setup({ master: true })
    const id = await seedSystemGroup(groups, ROLE.MASTER)

    expect(
      (await useCase.execute({ _id: id, actor: actorOf(ACTOR_ID) })).value,
    ).toMatchObject({ _id: id, slug: ROLE.MASTER })
  })
})

/** The catalog and the groups in memory, for this spec. */
function memoryStores(): UserGroupStores {
  const catalog = new PermissionMemoryRepository()
  return { catalog, groups: new UserGroupMemoryRepository(catalog) }
}
