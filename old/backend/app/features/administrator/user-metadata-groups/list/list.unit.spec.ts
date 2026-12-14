import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedMetadataGroup } from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupListUseCase from './list.use-case'

describe('user-metadata-groups > list', () => {
  it('lists the live groups by position', async () => {
    const world = new MemoryWorld()
    await seedMetadataGroup(world.userMetadataGroups, {
      name: 'B',
      slug: 'b',
      order: 1,
    })
    await seedMetadataGroup(world.userMetadataGroups, {
      name: 'A',
      slug: 'a',
      order: 0,
    })
    const useCase = world.build<AdministratorUserMetadataGroupListUseCase>(
      AdministratorUserMetadataGroupListUseCase,
    )

    const result = await useCase.execute({ actor: actorOf('u-1') })

    if (result.isLeft()) throw result.value
    expect(result.value.map((group) => group.slug)).toEqual(['a', 'b'])
  })
})
