import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedMetadataGroup } from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupDeleteUseCase from './delete.use-case'

const ACTOR = actorOf('u-1')

function setup(): {
  readonly world: MemoryWorld
  readonly useCase: AdministratorUserMetadataGroupDeleteUseCase
} {
  const world = new MemoryWorld()
  return {
    world,
    useCase: world.build(AdministratorUserMetadataGroupDeleteUseCase),
  }
}

describe('user-metadata-groups > delete', () => {
  it('sends the group to the trash', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({ _id: group.id, actor: ACTOR })

    expect(result.isRight()).toBe(true)
    expect(await world.userMetadataGroups.findActiveById(group.id)).toBeNull()
    expect(await world.userMetadataGroups.slugTaken(group.slug)).toBe(false)
  })

  it('answers 404 for a group already in the trash', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)
    await useCase.execute({ _id: group.id, actor: ACTOR })

    const result = await useCase.execute({ _id: group.id, actor: ACTOR })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_GROUP_NOT_FOUND',
    })
  })
})
