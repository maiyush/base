import type { Resolver } from 'react-hook-form'
import { describe, expect, it } from 'vitest'

import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataGroupShowResponse,
} from '@lowcodejs/shared'

import { FIELD_FORMAT, FIELD_TYPE } from './entity'
import type { RowValues } from './table'
import {
  editableMetadataFields,
  liveMetadataGroups,
  metadataDefaults,
  metadataDisplayValue,
  metadataFieldPath,
  metadataFieldToField,
  metadataListColumns,
  metadataPayload,
  validateMetadata,
  withMetadataValidation,
} from './user-metadata'

function field(
  slug: string,
  overrides: Partial<AdministratorUserMetadataFieldShowResponse> = {},
): AdministratorUserMetadataFieldShowResponse {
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
  fields: Array<AdministratorUserMetadataFieldShowResponse>,
  overrides: Partial<AdministratorUserMetadataGroupShowResponse> = {},
): AdministratorUserMetadataGroupShowResponse {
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
    createdAt: '2026-10-26T00:00:00.000Z',
    updatedAt: null,
    ...overrides,
  }
}

const CPF = field('cpf', { format: FIELD_FORMAT.CPF, required: true })
const TELEFONE = field('telefone', {
  format: FIELD_FORMAT.PHONE,
  permissions: { selfEdit: true, visibleInList: false },
})
const SETOR = field('setor', {
  type: FIELD_TYPE.DROPDOWN,
  dropdown: [{ id: 'ti', label: 'TI', color: null }],
})
const DADOS = group('dados', [CPF, TELEFONE, SETOR])

describe('user-metadata > groups and fields', () => {
  it('keeps only the groups that are on and have fields', () => {
    const live = liveMetadataGroups([
      DADOS,
      group('off', [field('a')], { active: false }),
      group('empty', []),
    ])

    expect(live.map((item) => item.slug)).toEqual(['dados'])
  })

  it('lists as columns only the fields marked visibleInList of live groups', () => {
    const shown = { selfEdit: false, visibleInList: true }
    const departamento = field('departamento', { permissions: shown })
    const columns = metadataListColumns([
      group('dados', [CPF, departamento]),
      group('off', [field('ramal', { permissions: shown })], {
        active: false,
      }),
    ])

    expect(
      columns.map((column) => `${column.group.slug}.${column.field.slug}`),
    ).toEqual(['dados.departamento'])
  })

  it('gives the owner only the selfEdit fields', () => {
    expect(editableMetadataFields(DADOS, true).map((f) => f.slug)).toEqual([
      'telefone',
    ])
    expect(editableMetadataFields(DADOS, false)).toHaveLength(3)
  })

  it('names the form path after group and field', () => {
    expect(metadataFieldPath(DADOS, CPF)).toBe('metadata.dados.cpf')
  })

  it('turns the field into a row field the renderer reads', () => {
    expect(metadataFieldToField(SETOR)).toMatchObject({
      slug: 'setor',
      type: FIELD_TYPE.DROPDOWN,
      dropdown: [{ id: 'ti', label: 'TI', color: null }],
      trashed: false,
    })
  })
})

describe('user-metadata > defaults and payload', () => {
  it('starts empty on a new account: text as "" and lists as []', () => {
    expect(metadataDefaults([DADOS], undefined)).toEqual({
      dados: { cpf: '', telefone: '', setor: [] },
    })
  })

  it('starts from what the account stores, ignoring undefined keys', () => {
    const defaults = metadataDefaults([DADOS], {
      dados: { cpf: '529.982.247-25', setor: ['ti'], removido: 'x' },
    })

    expect(defaults).toEqual({
      dados: { cpf: '529.982.247-25', telefone: '', setor: ['ti'] },
    })
  })

  it('sends the empty text as null and the list as list', () => {
    const payload = metadataPayload(
      { dados: { cpf: '529.982.247-25', telefone: '', setor: ['ti'] } },
      [DADOS],
      false,
    )

    expect(payload).toEqual({
      dados: { cpf: '529.982.247-25', telefone: null, setor: ['ti'] },
    })
  })

  it('sends only the selfEdit fields for the owner', () => {
    const payload = metadataPayload(
      {
        dados: {
          cpf: '529.982.247-25',
          telefone: '(11) 91234-5678',
          setor: [],
        },
      },
      [DADOS],
      true,
    )

    expect(payload).toEqual({ dados: { telefone: '(11) 91234-5678' } })
  })
})

describe('user-metadata > validation', () => {
  it('names the field that failed by its form path', () => {
    const errors = validateMetadata(
      { dados: { cpf: '111.111.111-11', telefone: '', setor: [] } },
      [DADOS],
      false,
    )

    expect(Object.keys(errors)).toEqual(['metadata.dados.cpf'])
  })

  it('asks for the required field, and does not ask the owner for it', () => {
    const empty = { dados: { cpf: '', telefone: '', setor: [] } }

    expect(Object.keys(validateMetadata(empty, [DADOS], false))).toEqual([
      'metadata.dados.cpf',
    ])
    expect(validateMetadata(empty, [DADOS], true)).toEqual({})
  })
})

describe('user-metadata > display', () => {
  it('shows the label of the option instead of its id', () => {
    expect(metadataDisplayValue(SETOR, ['ti'])).toBe('TI')
  })

  it('shows a dash for an empty value', () => {
    expect(metadataDisplayValue(CPF, undefined)).toBe('—')
    expect(metadataDisplayValue(CPF, '')).toBe('—')
    expect(metadataDisplayValue(SETOR, [])).toBe('—')
  })

  it('shows the text as it is', () => {
    expect(metadataDisplayValue(CPF, '529.982.247-25')).toBe('529.982.247-25')
  })
})

type Values = { name: string; metadata?: Record<string, RowValues> }

describe('user-metadata > composed resolver', () => {
  const ok: Resolver<Values> = (values) =>
    Promise.resolve({ values, errors: {} })
  const options = { fields: {}, shouldUseNativeValidation: false }
  const resolver = withMetadataValidation(
    ok,
    [DADOS],
    false,
    (values) => values.metadata,
  )

  it('lets the base result through when the metadata is valid', async () => {
    const values = {
      name: 'Ana',
      metadata: { dados: { cpf: '529.982.247-25', telefone: '', setor: [] } },
    }

    const result = await resolver(values, undefined, options)

    expect(result).toEqual({ values, errors: {} })
  })

  it('nests the metadata messages under the field path and blocks the submit', async () => {
    const result = await resolver(
      {
        name: 'Ana',
        metadata: { dados: { cpf: '111.111.111-11', telefone: '', setor: [] } },
      },
      undefined,
      options,
    )

    expect(result.values).toEqual({})
    expect(result.errors).toMatchObject({
      metadata: { dados: { cpf: { type: 'validate' } } },
    })
  })

  it('keeps the errors the base resolver found', async () => {
    const failing: Resolver<Values> = () =>
      Promise.resolve({
        values: {},
        errors: { name: { type: 'required', message: 'Informe o nome' } },
      })
    const composed = withMetadataValidation(
      failing,
      [DADOS],
      false,
      (values) => values.metadata,
    )

    const result = await composed(
      { name: '', metadata: { dados: { cpf: '', telefone: '', setor: [] } } },
      undefined,
      options,
    )

    expect(result.errors).toMatchObject({
      name: { message: 'Informe o nome' },
      metadata: { dados: { cpf: { type: 'validate' } } },
    })
  })
})
