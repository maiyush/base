import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedMetadataGroup } from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupReorderUseCase from './reorder.use-case'

const ACTOR = actorOf('u-1')

function setup(): {
  readonly world: MemoryWorld
  readonly useCase: AdministratorUserMetadataGroupReorderUseCase
} {
  const world = new MemoryWorld()
  return {
    world,
    useCase: world.build(AdministratorUserMetadataGroupReorderUseCase),
  }
}

describe('user-metadata-groups > reorder', () => {
  it('writes the position of each group', async () => {
    const { world, useCase } = setup()
    const first = await seedMetadataGroup(world.userMetadataGroups, {
      name: 'A',
      slug: 'a',
      order: 0,
    })
    const second = await seedMetadataGroup(world.userMetadataGroups, {
      name: 'B',
      slug: 'b',
      order: 1,
    })

    const result = await useCase.execute({
      items: [
        { _id: first.id, order: 1 },
        { _id: second.id, order: 0 },
      ],
      actor: ACTOR,
    })

    expect(result.isRight()).toBe(true)
    expect(
      (await world.userMetadataGroups.listActive()).map((group) => group.slug),
    ).toEqual(['b', 'a'])
  })

  it('answers 404 and writes nothing when one id is missing', async () => {
    const { world, useCase } = setup()
    const first = await seedMetadataGroup(world.userMetadataGroups, {
      name: 'A',
      slug: 'a',
    })

    const result = await useCase.execute({
      items: [
        { _id: first.id, order: 5 },
        { _id: '0'.repeat(24), order: 0 },
      ],
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_GROUP_NOT_FOUND',
    })
    const [stored] = await world.userMetadataGroups.listActive()
    expect(stored?.order).toBe(0)
  })
})
