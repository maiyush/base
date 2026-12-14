import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedMetadataGroup } from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupUpdateUseCase from './update.use-case'

const ACTOR = actorOf('u-1')

function setup(): {
  readonly world: MemoryWorld
  readonly useCase: AdministratorUserMetadataGroupUpdateUseCase
} {
  const world = new MemoryWorld()
  return {
    world,
    useCase: world.build(AdministratorUserMetadataGroupUpdateUseCase),
  }
}

describe('user-metadata-groups > update', () => {
  it('renames and keeps the slug', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      _id: group.id,
      name: 'RH',
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      name: 'RH',
      slug: 'dados-funcionais',
    })
  })

  it('keeps the description when the key is absent and clears it with null', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)
    await useCase.execute({
      _id: group.id,
      description: 'Texto',
      actor: ACTOR,
    })

    const kept = await useCase.execute({
      _id: group.id,
      active: false,
      actor: ACTOR,
    })
    const cleared = await useCase.execute({
      _id: group.id,
      description: null,
      actor: ACTOR,
    })

    expect(kept.value).toMatchObject({ description: 'Texto', active: false })
    expect(cleared.value).toMatchObject({ description: null })
  })

  it('answers 404 for a missing group', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      _id: '0'.repeat(24),
      name: 'X',
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_GROUP_NOT_FOUND',
    })
  })
})
