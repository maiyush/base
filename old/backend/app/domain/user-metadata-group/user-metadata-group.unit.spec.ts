import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { UserMetadataGroup } from './user-metadata-group.entity'

function group(): UserMetadataGroup {
  return UserMetadataGroup.create({
    id: 'g1',
    name: 'Dados funcionais',
    slug: 'dados-funcionais',
    order: 0,
  })
}

function withField(slug = 'cpf'): UserMetadataGroup {
  const created = group()
  created.addField({
    slug,
    name: 'CPF',
    type: FIELD_TYPE.TEXT_SHORT,
    format: FIELD_FORMAT.CPF,
  })
  return created
}

describe('user metadata group', () => {
  describe('addField', () => {
    it('adds a field with the defaults', () => {
      const created = group()

      const result = created.addField({
        slug: 'cpf',
        name: 'CPF',
        type: FIELD_TYPE.TEXT_SHORT,
        format: FIELD_FORMAT.CPF,
      })

      expect(result.isRight()).toBe(true)
      expect(created.fields).toEqual([
        {
          slug: 'cpf',
          name: 'CPF',
          type: FIELD_TYPE.TEXT_SHORT,
          required: false,
          multiple: false,
          format: FIELD_FORMAT.CPF,
          validations: [],
          dropdown: [],
          category: [],
          widthInForm: 50,
          permissions: { selfEdit: false, visibleInList: false },
        },
      ])
    })

    it.each([
      FIELD_TYPE.RELATIONSHIP,
      FIELD_TYPE.FIELD_GROUP,
      FIELD_TYPE.REACTION,
      FIELD_TYPE.EVALUATION,
      FIELD_TYPE.FILE,
      FIELD_TYPE.USER,
      FIELD_TYPE.CREATOR,
    ])('refuses the type %s', (type) => {
      const result = group().addField({ slug: 'x', name: 'X', type })

      expect(result.value).toEqual({
        code: 'USER_METADATA_FIELD_TYPE_NOT_ALLOWED',
      })
    })

    it('refuses a slug already in the group', () => {
      const result = withField().addField({
        slug: 'cpf',
        name: 'Outro',
        type: FIELD_TYPE.TEXT_SHORT,
      })

      expect(result.value).toEqual({ code: 'USER_METADATA_FIELD_SLUG_TAKEN' })
    })

    it.each(['IS_UNIQUE', 'ARE_UNIQUE_VALUES'] as const)(
      'refuses the %s rule, which needs a table',
      (rule) => {
        const result = group().addField({
          slug: 'x',
          name: 'X',
          type: FIELD_TYPE.TEXT_SHORT,
          validations: [{ rule, config: {} }],
        })

        expect(result.value).toEqual({
          code: 'USER_METADATA_FIELD_RULE_NOT_ALLOWED',
        })
      },
    )

    it('refuses a dropdown with no options or with repeated labels', () => {
      const empty = group().addField({
        slug: 'a',
        name: 'A',
        type: FIELD_TYPE.DROPDOWN,
      })
      const repeated = group().addField({
        slug: 'b',
        name: 'B',
        type: FIELD_TYPE.DROPDOWN,
        dropdown: [
          { id: '1', label: 'TI' },
          { id: '2', label: ' ti ' },
        ],
      })

      expect(empty.value).toEqual({
        code: 'USER_METADATA_FIELD_OPTIONS_INVALID',
      })
      expect(repeated.value).toEqual({
        code: 'USER_METADATA_FIELD_OPTIONS_INVALID',
      })
    })
  })

  describe('updateField', () => {
    it('replaces what the edit sends and keeps slug and type', () => {
      const created = withField()

      const result = created.updateField('cpf', {
        name: 'Documento',
        required: true,
        permissions: { selfEdit: true },
      })

      expect(result.isRight()).toBe(true)
      expect(created.fields[0]).toMatchObject({
        slug: 'cpf',
        type: FIELD_TYPE.TEXT_SHORT,
        name: 'Documento',
        required: true,
        format: FIELD_FORMAT.CPF,
        permissions: { selfEdit: true, visibleInList: false },
      })
    })

    it('refuses a rule that needs a table on an edit', () => {
      const created = withField()

      const result = created.updateField('cpf', {
        validations: [{ rule: 'IS_UNIQUE', config: {} }],
      })

      expect(result.value).toEqual({
        code: 'USER_METADATA_FIELD_RULE_NOT_ALLOWED',
      })
      expect(created.fields[0]?.validations).toEqual([])
    })

    it('answers not found for a missing field', () => {
      const result = group().updateField('nada', { name: 'X' })

      expect(result.value).toEqual({ code: 'USER_METADATA_FIELD_NOT_FOUND' })
    })

    it('moves the field to the position', () => {
      const created = withField('a')
      created.addField({ slug: 'b', name: 'B', type: FIELD_TYPE.TEXT_SHORT })
      created.addField({ slug: 'c', name: 'C', type: FIELD_TYPE.TEXT_SHORT })

      created.updateField('c', { position: 0 })

      expect(created.fields.map((field) => field.slug)).toEqual(['c', 'a', 'b'])
    })
  })

  describe('removeField', () => {
    it('removes the field', () => {
      const created = withField()

      const result = created.removeField('cpf')

      expect(result.isRight()).toBe(true)
      expect(created.fields).toEqual([])
    })

    it('answers not found for a missing field', () => {
      expect(group().removeField('nada').value).toEqual({
        code: 'USER_METADATA_FIELD_NOT_FOUND',
      })
    })
  })

  it('renames without touching the slug', () => {
    const created = group()

    created.rename('RH', 'Dados do RH')

    expect(created.name).toBe('RH')
    expect(created.slug).toBe('dados-funcionais')
    expect(created.snapshot().description).toBe('Dados do RH')
  })
})
