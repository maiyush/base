import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  UserMetadataField,
  UserMetadataGroup,
  UserMetadataValues,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { MemoryWorld } from '#tests/memory-world-fixtures'

import UserMetadataValidatorService from './user-metadata-validator.service'

const LOCALE = 'pt-BR'

/** The real validator and rule registry over the memory world. */
function service(
  stored: ReadonlyArray<UserMetadataGroup> = [],
): UserMetadataValidatorService {
  const world = new MemoryWorld()
  for (const group of stored)
    world.userMetadataGroups.seed({
      ...group,
      id: group._id,
      fields: group.fields,
    })
  return world.build(UserMetadataValidatorService)
}

function field(
  slug: string,
  overrides: Partial<UserMetadataField> = {},
): UserMetadataField {
  return {
    slug,
    name: slug,
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    validations: [],
    dropdown: [],
    category: [],
    widthInForm: 50,
    permissions: { selfEdit: false, visibleInList: false },
    ...overrides,
  }
}

function group(
  slug: string,
  fields: UserMetadataField[],
  overrides: Partial<UserMetadataGroup> = {},
): UserMetadataGroup {
  return {
    _id: `id-${slug}`,
    slug,
    name: slug,
    description: null,
    order: 0,
    active: true,
    fields,
    trashed: false,
    trashedAt: null,
    createdAt: new Date(0),
    updatedAt: null,
    ...overrides,
  }
}

const FUNCTIONAL = group('dados', [
  field('cpf', { format: FIELD_FORMAT.CPF, required: true }),
  field('departamento'),
  field('telefone', {
    format: FIELD_FORMAT.PHONE,
    permissions: { selfEdit: true, visibleInList: false },
  }),
])

describe('UserMetadataValidatorService > validate', () => {
  it('stores the valid values of a new account', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: { dados: { cpf: '529.982.247-25', departamento: 'TI' } },
      current: {},
      mode: 'create',
      locale: LOCALE,
    })

    // The row payload validator stores the value without the mask.
    expect(result.value).toEqual({
      dados: { cpf: '52998224725', departamento: 'TI' },
    })
  })

  it('refuses an invalid CPF, naming group and field', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: { dados: { cpf: '111.111.111-11' } },
      current: {},
      mode: 'create',
      locale: LOCALE,
    })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toHaveProperty(['metadata.dados.cpf'])
  })

  it('asks for the required field of a new account, even with no group in the payload', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: {},
      current: {},
      mode: 'create',
      locale: LOCALE,
    })

    expect(result.value).toEqual({
      'metadata.dados.cpf': 'Este campo é obrigatório',
    })
  })

  it('on update keeps what the payload does not mention', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: { dados: { departamento: 'RH' } },
      current: { dados: { cpf: '529.982.247-25', departamento: 'TI' } },
      mode: 'update',
      locale: LOCALE,
    })

    expect(result.value).toEqual({
      dados: { cpf: '529.982.247-25', departamento: 'RH' },
    })
  })

  it('on update leaves a group the payload does not mention, required fields included', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: {},
      current: {},
      mode: 'update',
      locale: LOCALE,
    })

    expect(result.value).toEqual({})
  })

  it('drops keys with no definition from the payload and keeps the stored ones', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: {
        dados: { departamento: 'RH', intruso: 'x' },
        outro: { a: 'b' },
      },
      current: { antigo: { campo: 'fica' } },
      mode: 'update',
      locale: LOCALE,
    })

    expect(result.value).toEqual({
      antigo: { campo: 'fica' },
      dados: { departamento: 'RH' },
    })
  })

  it('takes only the selfEdit fields from the owner', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: { dados: { telefone: '(11) 91234-5678', departamento: 'CEO' } },
      current: { dados: { cpf: '529.982.247-25', departamento: 'TI' } },
      mode: 'update',
      selfEdit: true,
      locale: LOCALE,
    })

    expect(result.value).toEqual({
      dados: {
        cpf: '529.982.247-25',
        departamento: 'TI',
        telefone: '11912345678',
      },
    })
  })

  it('does not ask the owner for a required field they cannot edit', async () => {
    const result = await service().validate({
      groups: [FUNCTIONAL],
      payload: { dados: { telefone: '(11) 91234-5678' } },
      current: {},
      mode: 'update',
      selfEdit: true,
      locale: LOCALE,
    })

    expect(result.isRight()).toBe(true)
  })

  it('accepts a field named like a platform key', async () => {
    const result = await service().validate({
      groups: [group('rh', [field('status'), field('creator')])],
      payload: { rh: { status: 'ativo', creator: 'eu' } },
      current: {},
      mode: 'create',
      locale: LOCALE,
    })

    expect(result.value).toEqual({ rh: { status: 'ativo', creator: 'eu' } })
  })

  it('ignores a group that is turned off', async () => {
    const result = await service().validate({
      groups: [
        group('rh', [field('x', { required: true })], { active: false }),
      ],
      payload: { rh: { x: 'a' } },
      current: {},
      mode: 'create',
      locale: LOCALE,
    })

    expect(result.value).toEqual({})
  })

  it('runs the configured rules of the field', async () => {
    const result = await service().validate({
      groups: [
        group('rh', [
          field('nome', {
            validations: [{ rule: 'IS_ALPHA_NUMERIC', config: {} }],
          }),
        ]),
      ],
      payload: { rh: { nome: 'não pode!' } },
      current: {},
      mode: 'create',
      locale: LOCALE,
    })

    expect(result.value).toHaveProperty(['metadata.rh.nome'])
  })
})

describe('UserMetadataValidatorService > known', () => {
  it('keeps only the values that still have a group and a field', () => {
    const known = service().known(
      {
        dados: { cpf: '1', removido: 'x' },
        antigo: { campo: 'y' },
      },
      [FUNCTIONAL],
    )

    expect(known).toEqual({ dados: { cpf: '1' } })
  })

  it('leaves out the values of a group that is turned off', () => {
    const known = service().known({ rh: { x: 'a' } }, [
      group('rh', [field('x')], { active: false }),
    ])

    expect(known).toEqual({})
  })
})

describe('UserMetadataValidatorService > expose', () => {
  it('reduces the metadata of every account to the defined values', async () => {
    const accounts: Array<{ name: string; metadata: UserMetadataValues }> = [
      { name: 'Ana', metadata: { dados: { cpf: '1', removido: 'x' } } },
      { name: 'Bia', metadata: { antigo: { campo: 'y' } } },
    ]

    const shown = await service([FUNCTIONAL]).expose(accounts)

    expect(shown).toEqual([
      { name: 'Ana', metadata: { dados: { cpf: '1' } } },
      { name: 'Bia', metadata: {} },
    ])
  })

  it('does not read the groups for an empty list', async () => {
    expect(await service().expose([])).toEqual([])
  })
})
