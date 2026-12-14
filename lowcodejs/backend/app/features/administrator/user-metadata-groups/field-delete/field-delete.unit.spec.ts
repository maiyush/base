import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  seedMetadataGroup,
  TEXT_FIELD,
} from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupFieldDeleteUseCase from './field-delete.use-case'

const ACTOR = actorOf('u-1')

function setup(): {
  readonly world: MemoryWorld
  readonly useCase: AdministratorUserMetadataGroupFieldDeleteUseCase
} {
  const world = new MemoryWorld()
  return {
    world,
    useCase: world.build(AdministratorUserMetadataGroupFieldDeleteUseCase),
  }
}

describe('user-metadata-groups > field-delete', () => {
  it('removes the field from the group', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups, {
      fields: [TEXT_FIELD],
    })

    const result = await useCase.execute({
      _id: group.id,
      slug: 'departamento',
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({ fields: [] })
  })

  it('answers 404 for a missing field', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      _id: group.id,
      slug: 'nada',
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_FIELD_NOT_FOUND',
    })
  })
})
