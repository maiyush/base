import { describe, expect, it } from 'vitest'

import type {
  FieldConfigurationRelationship,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import {
  resolveRelationshipLabel,
  resolveRelationshipValue,
} from './relationship-label'
import { makeField, makeRow } from './test-factories'

const UUID = '924925cd-5f4f-468a-a297-90486a8d13e8'
const OBJECT_ID = '507f1f77bcf86cd799439011'

// Test fixtures: the case writes only the properties the resolver uses, and
// the factory completes the field with neutral defaults.
const fieldsFrom = (
  data: Array<Partial<WorkspaceFieldShowResponse>>,
): Array<WorkspaceFieldShowResponse> => data.map((over) => makeField(over))

// Fields of the related "cidades" table: a text (nome) and a dropdown (uf)
// whose options have an id (UUID) + label. Only the properties the
// resolver uses are filled in.
const CIDADE_FIELDS = fieldsFrom([
  { slug: 'nome', type: FIELD_TYPE.TEXT_SHORT },
  {
    slug: 'uf',
    type: FIELD_TYPE.DROPDOWN,
    dropdown: [
      { id: UUID, label: 'GO', color: null },
      { id: 'b2', label: 'SP', color: null },
    ],
  },
])

function makeRelConfig(
  overrides: Partial<FieldConfigurationRelationship>,
): FieldConfigurationRelationship {
  return {
    table: { _id: 't1', slug: 'cidades' },
    field: { _id: 'f1', slug: 'nome' },
    order: 'asc',
    ...overrides,
  }
}

describe('resolveRelationshipValue', () => {
  it('resolves a direct scalar field', () => {
    expect(resolveRelationshipValue({ nome: 'Uruana' }, 'nome')).toBe('Uruana')
  })

  it('walks a nested path in a populated relationship (array of objects)', () => {
    const row = { nome: 'Uruana', uf: [{ sigla: 'GO', _id: UUID }] }
    expect(resolveRelationshipValue(row, 'uf.sigla')).toBe('GO')
  })

  it('resolves the title when the path points to a populated relationship', () => {
    const row = { nome: 'Uruana', uf: [{ _id: UUID, nome: 'Goiás' }] }
    // Before the fix this returned '' (object) or the raw ID.
    expect(resolveRelationshipValue(row, 'uf')).toBe('Goiás')
  })

  it('does NOT expose a raw UUID when the relationship is not populated', () => {
    const row = { nome: 'Uruana', uf: [UUID] }
    expect(resolveRelationshipValue(row, 'uf')).toBe('')
  })

  it('does NOT expose a raw ObjectId when the relationship is not populated', () => {
    const row = { nome: 'Uruana', uf: [OBJECT_ID] }
    expect(resolveRelationshipValue(row, 'uf')).toBe('')
  })

  it('keeps multiple dropdown values (scalars) joined by comma', () => {
    const row = { tags: ['A', 'B', 'C'] }
    expect(resolveRelationshipValue(row, 'tags')).toBe('A, B, C')
  })

  it('joins titles of a populated multiple relationship', () => {
    const row = {
      autores: [{ nome: 'Ana' }, { nome: 'Bruno' }],
    }
    expect(resolveRelationshipValue(row, 'autores')).toBe('Ana, Bruno')
  })

  it('returns empty for a nonexistent path', () => {
    expect(resolveRelationshipValue({ nome: 'Uruana' }, 'inexistente')).toBe('')
  })

  it('maps a DROPDOWN option id to the label when fields is provided', () => {
    const row = { nome: 'Uruana', uf: [UUID] }
    expect(resolveRelationshipValue(row, 'uf', CIDADE_FIELDS)).toBe('GO')
  })

  it('maps multiple DROPDOWN options', () => {
    const row = { uf: [UUID, 'b2'] }
    expect(resolveRelationshipValue(row, 'uf', CIDADE_FIELDS)).toBe('GO, SP')
  })

  it('omits a nonexistent DROPDOWN option id instead of showing it', () => {
    const row = { uf: ['id-desconhecido'] }
    expect(resolveRelationshipValue(row, 'uf', CIDADE_FIELDS)).toBe('')
  })

  it('without fields, the raw DROPDOWN value (UUID) is suppressed', () => {
    const row = { uf: [UUID] }
    expect(resolveRelationshipValue(row, 'uf')).toBe('')
  })
})

describe('resolveRelationshipLabel', () => {
  it('builds a custom label with valid parts', () => {
    const row = makeRow({
      _id: UUID,
      nome: 'Uruana',
      uf: [makeRow({ sigla: 'GO' })],
    })
    const relConfig = makeRelConfig({
      customLabel: true,
      labelParts: [{ path: 'nome' }, { path: 'uf.sigla' }],
      labelSeparator: ' - ',
    })
    expect(resolveRelationshipLabel(row, relConfig)).toBe('Uruana - GO')
  })

  it('does not show "nome - <uuid>" when a part is an unpopulated relationship', () => {
    const row = makeRow({
      _id: UUID,
      nome: 'Uruana',
      uf: [UUID],
    })
    const relConfig = makeRelConfig({
      customLabel: true,
      labelParts: [{ path: 'nome' }, { path: 'uf' }],
      labelSeparator: ' - ',
    })
    // The "uf" part (raw ID) is suppressed; only the name is left.
    expect(resolveRelationshipLabel(row, relConfig)).toBe('Uruana')
  })

  it('resolves the title of a part that points to a populated relationship', () => {
    const row = makeRow({
      _id: UUID,
      nome: 'Uruana',
      uf: [makeRow({ _id: OBJECT_ID, nome: 'Goiás' })],
    })
    const relConfig = makeRelConfig({
      customLabel: true,
      labelParts: [{ path: 'nome' }, { path: 'uf' }],
      labelSeparator: ' - ',
    })
    expect(resolveRelationshipLabel(row, relConfig)).toBe('Uruana - Goiás')
  })

  it('builds a label with a translated DROPDOWN (reported bug scenario)', () => {
    const row = makeRow({
      _id: UUID,
      nome: 'Uruana',
      uf: [UUID],
    })
    const relConfig = makeRelConfig({
      customLabel: true,
      labelParts: [{ path: 'nome' }, { path: 'uf' }],
      labelSeparator: ' - ',
    })
    // Before: "Uruana - 924925cd-...". Now: "Uruana - GO".
    expect(resolveRelationshipLabel(row, relConfig, CIDADE_FIELDS)).toBe(
      'Uruana - GO',
    )
  })

  it('uses the legacy field fallback when customLabel is off', () => {
    const row = makeRow({ _id: UUID, nome: 'Uruana' })
    const relConfig = makeRelConfig({ field: { _id: 'f1', slug: 'nome' } })
    expect(resolveRelationshipLabel(row, relConfig)).toBe('Uruana')
  })

  it('falls back to "Sem título", never the raw _id, when nothing else resolves', () => {
    const row = makeRow({ _id: UUID })
    const relConfig = makeRelConfig({ field: { _id: 'f1', slug: 'nome' } })
    expect(resolveRelationshipLabel(row, relConfig)).toBe('Sem título')
  })
})
