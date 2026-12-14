import { RELATIONSHIP_ON_DELETE, RELATIONSHIP_SIDE } from '@lowcodejs/shared'
import type { RelationshipEndpoint } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { RelationshipDefinitionCreateInput } from './relationship-definition.entity'
import { RelationshipDefinition } from './relationship-definition.entity'

const AT = new Date('2026-10-16T12:00:00Z')

function end(
  table: string,
  field: string,
  label: string,
): RelationshipEndpoint {
  return {
    table: { _id: `table-${table}`, slug: table },
    field: { _id: `field-${field}`, slug: field },
    visible: true,
    label,
  }
}

const CUSTOMERS = end('clientes', 'tags', 'Clientes')
const TAGS = end('tags', 'clientes', 'Tags')

function definition(
  overrides: Partial<RelationshipDefinitionCreateInput> = {},
): RelationshipDefinition {
  return RelationshipDefinition.create({
    id: 'definition-1',
    source: CUSTOMERS,
    target: TAGS,
    onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
    createdAt: AT,
    ...overrides,
  })
}

describe('RelationshipDefinition', () => {
  describe('create', () => {
    it('is born live, named after the two labels when no name is given', () => {
      expect(definition().snapshot()).toEqual({
        id: 'definition-1',
        name: 'Clientes ↔ Tags',
        source: CUSTOMERS,
        target: TAGS,
        onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
        trashed: false,
        trashedAt: null,
        createdAt: AT,
        updatedAt: null,
      })
    })

    it('keeps the given name', () => {
      expect(definition({ name: 'Etiquetas' }).snapshot().name).toBe(
        'Etiquetas',
      )
    })
  })

  describe('ensureTouches', () => {
    it.each([['clientes'], ['tags']])('accepts the route table %s', (slug) => {
      expect(definition().ensureTouches(slug).isRight()).toBe(true)
    })

    it('refuses a route table that is neither end', () => {
      expect(definition().ensureTouches('pedidos').value).toEqual({
        code: 'RELATIONSHIP_ENDPOINT_MISMATCH',
      })
    })
  })

  describe('reconnect', () => {
    it('renames and changes the policy without touching the ends', () => {
      const subject = definition()

      const result = subject.reconnect(
        { name: 'Novo', onDelete: RELATIONSHIP_ON_DELETE.CASCADE },
        'clientes',
      )

      expect(result.value).toEqual({
        endpointsChanged: false,
        onDeleteChanged: true,
      })
      expect(subject.snapshot()).toMatchObject({
        name: 'Novo',
        onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
        source: CUSTOMERS,
        target: TAGS,
      })
    })

    it('counts an omitted policy as changed, as the fields sync has always done', () => {
      const result = definition().reconnect({ name: 'Novo' }, 'clientes')

      expect(result.value).toEqual({
        endpointsChanged: false,
        onDeleteChanged: true,
      })
    })

    it('does not count the same policy as changed', () => {
      const result = definition().reconnect(
        { onDelete: RELATIONSHIP_ON_DELETE.RESTRICT },
        'clientes',
      )

      expect(result.value).toMatchObject({ onDeleteChanged: false })
    })

    it('flags a new end and keeps the route table on the other one', () => {
      const subject = definition()
      const orders = end('pedidos', 'clientes', 'Pedidos')

      const result = subject.reconnect({ target: orders }, 'clientes')

      expect(result.value).toMatchObject({ endpointsChanged: true })
      expect(subject.snapshot().target).toEqual(orders)
    })

    it('refuses an edit that leaves the route table out, and changes nothing', () => {
      const subject = definition()

      const result = subject.reconnect(
        { source: end('pedidos', 'x', 'P'), name: 'Outro' },
        'clientes',
      )

      expect(result.value).toEqual({ code: 'RELATIONSHIP_ENDPOINT_MISMATCH' })
      expect(subject.snapshot()).toMatchObject({
        name: 'Clientes ↔ Tags',
        source: CUSTOMERS,
      })
    })
  })

  describe('route table', () => {
    it('belongs to the table of either end, and to no other', () => {
      const subject = definition()

      expect(subject.belongsToTable('clientes')).toBe(true)
      expect(subject.belongsToTable('tags')).toBe(true)
      expect(subject.belongsToTable('pedidos')).toBe(false)
    })

    it('matches a side only against the table of that end', () => {
      const subject = definition()

      expect(subject.sideMatches(RELATIONSHIP_SIDE.SOURCE, 'clientes')).toBe(
        true,
      )
      expect(subject.sideMatches(RELATIONSHIP_SIDE.TARGET, 'clientes')).toBe(
        false,
      )
    })

    it('tells the side of the route table, source when both are', () => {
      expect(definition().sideOf('tags')).toBe(RELATIONSHIP_SIDE.TARGET)
      expect(definition({ target: CUSTOMERS }).sideOf('clientes')).toBe(
        RELATIONSHIP_SIDE.SOURCE,
      )
    })

    it('names the other table, none in a self relationship', () => {
      expect(definition().otherTableThan('clientes')).toEqual(TAGS.table)
      expect(
        definition({ target: CUSTOMERS }).otherTableThan('clientes'),
      ).toBeUndefined()
    })

    it('names the table opposite to a side', () => {
      const subject = definition()

      expect(subject.tableIdOppositeTo(RELATIONSHIP_SIDE.SOURCE)).toBe(
        'table-tags',
      )
      expect(subject.tableIdOppositeTo(RELATIONSHIP_SIDE.TARGET)).toBe(
        'table-clientes',
      )
    })
  })

  it('restores the stored state as it is', () => {
    const stored = { ...definition().snapshot(), trashed: true, trashedAt: AT }

    expect(RelationshipDefinition.restore(stored).snapshot()).toEqual(stored)
  })
})
