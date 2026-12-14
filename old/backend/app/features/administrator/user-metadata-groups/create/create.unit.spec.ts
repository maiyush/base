import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedMetadataGroup } from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupCreateUseCase from './create.use-case'

const ACTOR = actorOf('u-1')

function setup(): {
  readonly world: MemoryWorld
  readonly useCase: AdministratorUserMetadataGroupCreateUseCase
} {
  const world = new MemoryWorld()
  return {
    world,
    useCase: world.build(AdministratorUserMetadataGroupCreateUseCase),
  }
}

describe('user-metadata-groups > create', () => {
  it('creates the group last, with the slug derived from the name', async () => {
    const { world, useCase } = setup()
    await seedMetadataGroup(world.userMetadataGroups, {
      name: 'RH',
      slug: 'rh',
      order: 0,
    })

    const result = await useCase.execute({
      name: 'Dados funcionais',
      description: 'Vínculo com a empresa',
      actor: ACTOR,
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      slug: 'dados-funcionais',
      name: 'Dados funcionais',
      description: 'Vínculo com a empresa',
      order: 1,
      active: true,
      fields: [],
    })
  })

  it('answers 409 when a live group holds the slug and writes nothing', async () => {
    const { world, useCase } = setup()
    await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      name: 'Dados Funcionais',
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_METADATA_GROUP_ALREADY_EXISTS',
    })
    expect(await world.userMetadataGroups.listActive()).toHaveLength(1)
  })

  it('answers 400 for a name that has no slug', async () => {
    const { world, useCase } = setup()

    const result = await useCase.execute({ name: '!!!', actor: ACTOR })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
    expect(await world.userMetadataGroups.listActive()).toHaveLength(0)
  })

  // Two simultaneous creates both read the slug as free and both insert: the
  // unique index refuses the second, which is the same 409.
  it('answers 409 when the unique index refuses a concurrent insert', async () => {
    const { world, useCase } = setup()
    world.userMetadataGroups.create = async (): Promise<never> => {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    }

    const result = await useCase.execute({ name: 'Corrida', actor: ACTOR })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_METADATA_GROUP_ALREADY_EXISTS',
    })
  })
})
