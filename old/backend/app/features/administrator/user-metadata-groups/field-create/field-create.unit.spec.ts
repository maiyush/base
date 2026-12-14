import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  metadataRuleRegistry,
  seedMetadataGroup,
} from '#tests/user-metadata-group-fixtures'

import AdministratorUserMetadataGroupFieldCreateUseCase from './field-create.use-case'

const ACTOR = actorOf('u-1')

function setup(inapplicable: string | null = null): {
  readonly world: MemoryWorld
  readonly useCase: AdministratorUserMetadataGroupFieldCreateUseCase
} {
  const world = new MemoryWorld()
  return {
    world,
    useCase: world.build(AdministratorUserMetadataGroupFieldCreateUseCase, [
      metadataRuleRegistry(inapplicable),
    ]),
  }
}

const BASE = {
  format: null,
  validations: [],
  dropdown: [],
  category: [],
  actor: ACTOR,
}

describe('user-metadata-groups > field-create', () => {
  it('adds the field with a key slug (no hyphen)', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      ...BASE,
      _id: group.id,
      name: 'Data de admissão',
      type: FIELD_TYPE.DATE,
    })

    expect(result.value).toMatchObject({
      fields: [{ slug: 'data_de_admissao', type: FIELD_TYPE.DATE }],
    })
  })

  it('answers 400 for a type that cannot live in a user', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      ...BASE,
      _id: group.id,
      name: 'Pai',
      type: FIELD_TYPE.RELATIONSHIP,
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
    const [stored] = await world.userMetadataGroups.listActive()
    expect(stored?.snapshot().fields).toEqual([])
  })

  it('answers 409 for a field name already in the group', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)
    const body = {
      ...BASE,
      _id: group.id,
      name: 'CPF',
      type: FIELD_TYPE.TEXT_SHORT,
      format: FIELD_FORMAT.CPF,
    }
    await useCase.execute(body)

    const result = await useCase.execute(body)

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_METADATA_FIELD_ALREADY_EXISTS',
    })
  })

  it('answers 404 for a missing group', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      ...BASE,
      _id: '0'.repeat(24),
      name: 'CPF',
      type: FIELD_TYPE.TEXT_SHORT,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'USER_METADATA_GROUP_NOT_FOUND',
    })
  })

  it('answers 422 INVALID_FIELD_VALIDATION for a rule that does not fit the type', async () => {
    const { world, useCase } = setup('IS_CPF')
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      ...BASE,
      _id: group.id,
      name: 'Admissão',
      type: FIELD_TYPE.DATE,
      validations: [{ rule: 'IS_CPF', config: {} }],
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_FIELD_VALIDATION',
    })
  })

  it('answers 422 for a unique-value rule and writes nothing', async () => {
    const { world, useCase } = setup()
    const group = await seedMetadataGroup(world.userMetadataGroups)

    const result = await useCase.execute({
      ...BASE,
      _id: group.id,
      name: 'Matrícula',
      type: FIELD_TYPE.TEXT_SHORT,
      validations: [{ rule: 'IS_UNIQUE', config: {} }],
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_FIELD_VALIDATION',
    })
    const [stored] = await world.userMetadataGroups.listActive()
    expect(stored?.snapshot().fields).toEqual([])
  })
})
