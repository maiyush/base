import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  metadataRuleRegistry,
  seedMetadataGroup,
  TEXT_FIELD,
} from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupFieldUpdateUseCase from './field-update.use-case'

const ACTOR = actorOf('u-1')

function useCaseFor(
  world: MemoryWorld,
  inapplicable: string | null = null,
): AdministratorUserMetadataGroupFieldUpdateUseCase {
  return world.build(AdministratorUserMetadataGroupFieldUpdateUseCase, [
    metadataRuleRegistry(inapplicable),
  ])
}

describe('user-metadata-groups > field-update', () => {
  it('edits the field and keeps the slug and the type', async () => {
    const world = new MemoryWorld()
    const group = await seedMetadataGroup(world.userMetadataGroups, {
      fields: [TEXT_FIELD],
    })

    const result = await useCaseFor(world).execute({
      _id: group.id,
      slug: 'departamento',
      name: 'Setor',
      required: true,
      permissions: { selfEdit: true },
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      fields: [
        {
          slug: 'departamento',
          name: 'Setor',
          required: true,
          permissions: { selfEdit: true, visibleInList: false },
        },
      ],
    })
  })

  it('answers 404 for a missing field', async () => {
    const world = new MemoryWorld()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCaseFor(world).execute({
      _id: group.id,
      slug: 'nada',
      actor: ACTOR,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_FIELD_NOT_FOUND',
    })
  })

  it('answers 422 for a rule that does not fit the type or counts rows', async () => {
    const world = new MemoryWorld()
    const group = await seedMetadataGroup(world.userMetadataGroups, {
      fields: [TEXT_FIELD],
    })

    const misfit = await useCaseFor(world, 'IS_CPF').execute({
      _id: group.id,
      slug: 'departamento',
      validations: [{ rule: 'IS_CPF', config: {} }],
      actor: ACTOR,
    })
    const unique = await useCaseFor(world).execute({
      _id: group.id,
      slug: 'departamento',
      validations: [{ rule: 'IS_UNIQUE', config: {} }],
      actor: ACTOR,
    })

    expect(misfit.value).toMatchObject({ status: 422 })
    expect(unique.value).toMatchObject({
      status: 422,
      code: 'INVALID_FIELD_VALIDATION',
    })
  })
})
