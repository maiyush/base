import { FIELD_FORMAT, FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { GroupConfiguration } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import { MaskedTextRows } from './_shared.masked-text-rows'

const cpf = FieldFactory.makeField({
  slug: 'cpf',
  type: FIELD_TYPE.TEXT_SHORT,
  format: FIELD_FORMAT.CPF,
})
const fone = FieldFactory.makeField({
  slug: 'fone',
  type: FIELD_TYPE.TEXT_SHORT,
  format: FIELD_FORMAT.PHONE,
})
const doc = FieldFactory.makeField({
  slug: 'doc',
  type: FIELD_TYPE.TEXT_SHORT,
  validations: [{ rule: FIELD_VALIDATION.IS_CNPJ, config: {} }],
})
const name = FieldFactory.makeField({
  slug: 'nome',
  type: FIELD_TYPE.TEXT_SHORT,
})
const contacts = FieldFactory.makeField({
  slug: 'contatos',
  type: FIELD_TYPE.FIELD_GROUP,
  group: { slug: 'contatos-grupo' },
})
const group: GroupConfiguration = {
  slug: 'contatos-grupo',
  name: 'Contatos',
  fields: [fone, name],
  _schema: {},
}

const plan = MaskedTextRows.plan({
  fields: [cpf, doc, name, contacts],
  groups: [group],
})

describe('83: CPF, CNPJ and phone written as digits only', () => {
  it('finds the fields by format, by rule and inside the group', () => {
    expect(plan).toEqual({
      fields: [
        { slug: 'cpf', keys: ['CPF'] },
        { slug: 'doc', keys: ['IS_CNPJ'] },
      ],
      groups: [
        { slug: 'contatos', fields: [{ slug: 'fone', keys: ['PHONE'] }] },
      ],
    })
    expect(
      MaskedTextRows.isEmpty(MaskedTextRows.plan({ fields: [name] })),
    ).toBe(true)
  })

  it('swaps the mask for the digits, at the root and in the group item', () => {
    const row = {
      _id: 'r1',
      cpf: '529.982.247-25',
      doc: '11.222.333/0001-81',
      nome: '529.982.247-25',
      contatos: [
        { _id: 'i1', fone: '(11) 93456-7890', nome: 'Ana' },
        { _id: 'i2', fone: '1134567890', nome: 'Bia' },
      ],
    }

    expect(MaskedTextRows.rewrite(row, plan)).toEqual({
      cpf: '52998224725',
      doc: '11222333000181',
      contatos: [
        { _id: 'i1', fone: '11934567890', nome: 'Ana' },
        { _id: 'i2', fone: '1134567890', nome: 'Bia' },
      ],
    })
  })

  it('a row already in digits, empty or outside the mask stays out (idempotent)', () => {
    expect(
      MaskedTextRows.rewrite(
        { cpf: '52998224725', contatos: [{ fone: '1134567890' }] },
        plan,
      ),
    ).toBeNull()
    expect(
      MaskedTextRows.rewrite({ cpf: null, contatos: null }, plan),
    ).toBeNull()
    expect(MaskedTextRows.rewrite({ cpf: '529.982' }, plan)).toBeNull()
  })
})
