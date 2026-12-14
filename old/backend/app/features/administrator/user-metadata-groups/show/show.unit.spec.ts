import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  seedMetadataGroup,
  TEXT_FIELD,
} from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupShowUseCase from './show.use-case'

const ACTOR = actorOf('u-1')

describe('user-metadata-groups > show', () => {
  it('answers the group with its fields', async () => {
    const world = new MemoryWorld()
    const group = await seedMetadataGroup(world.userMetadataGroups, {
      fields: [TEXT_FIELD],
    })
    const useCase = world.build<AdministratorUserMetadataGroupShowUseCase>(
      AdministratorUserMetadataGroupShowUseCase,
    )

    const result = await useCase.execute({ _id: group.id, actor: ACTOR })

    expect(result.value).toMatchObject({
      _id: group.id,
      slug: 'dados-funcionais',
      fields: [{ slug: 'departamento', name: 'Departamento' }],
    })
  })

  it('answers 404 for a missing group', async () => {
    const useCase =
      new MemoryWorld().build<AdministratorUserMetadataGroupShowUseCase>(
        AdministratorUserMetadataGroupShowUseCase,
      )

    const result = await useCase.execute({
      _id: '0'.repeat(24),
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_GROUP_NOT_FOUND',
    })
  })
})
