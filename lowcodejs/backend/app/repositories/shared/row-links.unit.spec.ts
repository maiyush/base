import { FIELD_FORMAT } from '@lowcodejs/shared'
import type {
  Field,
  FieldConfigurationRelationship,
  Table,
} from '@lowcodejs/shared'
import type { Document } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'
import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import type { RowFindResult } from '#repositories/shared/row-collection'

import type { RowLinkDoc } from './row-links'
import { RowLinks } from './row-links'

/**
 * REVERSE side of 1:N (Categories -> Products). The children do not go through the
 * populate (transient path), and the hydrate returned only each one's id: the
 * list showed the count or the id, never the product name.
 */

const OWNER_TABLE_ID = 'tabela-produtos'
const FK_SLUG = 'categoria'

const name = FieldFactory.makeTextShortField({ slug: 'nome', name: 'Nome' })
const code = FieldFactory.makeTextShortField({ slug: 'codigo', name: 'Codigo' })
const password = FieldFactory.makePasswordField({
  slug: 'senha',
  name: 'Senha',
})

type Captured = { projection: Document | null }

function mirrorField(
  overrides: Partial<FieldConfigurationRelationship> = {},
): Field {
  return FieldFactory.makeRelationshipField(
    {
      table: { _id: OWNER_TABLE_ID, slug: 'produtos' },
      field: { _id: name._id, slug: 'nome' },
      order: 'asc',
      relationshipId: 'definicao-1',
      side: 'target',
      mirror: { multiple: false, visible: true },
      ...overrides,
    },
    { slug: 'produtos', multiple: true },
  )
}

async function makeLinks(
  children: Document[],
  captured: Captured,
): Promise<RowLinks> {
  const ownerTable: Table = TableFactory.makeTable({
    _id: OWNER_TABLE_ID,
    slug: 'produtos',
    fields: [password, name, code],
    layoutFields: {
      title: code._id,
      description: null,
      cover: null,
      category: null,
      startDate: null,
      endDate: null,
      color: null,
      participants: null,
      reminder: null,
    },
    rowSlugFieldId: null,
  })

  const definitions = new RelationshipDefinitionMemoryRepository()
  await definitions.create(
    RelationshipDefinition.create({
      id: 'definicao-1',
      source: {
        table: { _id: OWNER_TABLE_ID, slug: 'produtos' },
        field: { _id: 'campo-fk', slug: FK_SLUG },
        visible: true,
        label: 'Categoria',
      },
      target: {
        table: { _id: 'tabela-categorias', slug: 'categorias' },
        field: { _id: 'campo-espelho', slug: 'produtos' },
        visible: true,
        label: 'Produtos',
      },
      onDelete: 'RESTRICT',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    }),
  )

  return new RowLinks({
    definitions,
    fields: { findActiveById: async () => null },
    tables: { activeDetail: async () => ownerTable },
    links: new RelationshipLinkMemoryRepository(),
    rows: async () => ({
      find: (filter, options): RowFindResult => {
        captured.projection = options?.projection ?? null
        const condition: unknown = filter?.[FK_SLUG]
        let parents: unknown[] = []
        if (
          typeof condition === 'object' &&
          condition !== null &&
          '$in' in condition &&
          Array.isArray(condition.$in)
        )
          parents = condition.$in
        return {
          toArray: async () =>
            children
              .filter((child) => parents.includes(String(child[FK_SLUG])))
              .map((child) => ({ ...child, _id: child['_id'] })),
        }
      },
      updateMany: async () => ({
        matchedCount: 0,
        modifiedCount: 0,
        upsertedCount: 0,
        upsertedId: null,
      }),
    }),
  })
}

function parent(id: string): RowLinkDoc {
  return { _id: { toString: (): string => id } }
}

describe('RowLinks.hydrate (lado REVERSE)', () => {
  it('returns each child with the _id and the label, grouped by parent', async () => {
    const captured: Captured = { projection: null }
    const links = await makeLinks(
      [
        {
          _id: 'p1',
          categoria: 'c1',
          nome: 'Caneta',
          codigo: 'CN-1',
          senha: 'hash',
        },
        { _id: 'p2', categoria: 'c1', nome: 'Lapis', codigo: 'LP-2' },
        { _id: 'p3', categoria: 'c2', nome: 'Caderno', codigo: 'CD-3' },
      ],
      captured,
    )

    const c1 = parent('c1')
    const c2 = parent('c2')
    const c3 = parent('c3')
    await links.hydrate([mirrorField()], [c1, c2, c3])

    expect(c1['produtos']).toEqual([
      { _id: 'p1', nome: 'Caneta', codigo: 'CN-1' },
      { _id: 'p2', nome: 'Lapis', codigo: 'LP-2' },
    ])
    expect(c2['produtos']).toEqual([
      { _id: 'p3', nome: 'Caderno', codigo: 'CD-3' },
    ])
    // A parent without children stays an empty array (read-compat).
    expect(c3['produtos']).toEqual([])

    // The field label and the table title come in; the password and the FK do not.
    expect(captured.projection).toEqual({
      _id: 1,
      categoria: 1,
      nome: 1,
      codigo: 1,
      trashed: 1,
    })
  })

  it('includes the root of the composite label labelParts and ignores a missing field', async () => {
    const captured: Captured = { projection: null }
    const links = await makeLinks([], captured)

    const field = mirrorField({
      customLabel: true,
      labelParts: [
        { path: 'codigo' },
        { path: 'fornecedor.nome' },
        { path: 'senha' },
      ],
    })
    await links.hydrate([field], [parent('c1')])

    expect(captured.projection).toEqual({
      _id: 1,
      categoria: 1,
      nome: 1,
      codigo: 1,
      trashed: 1,
    })
  })

  it('does not project a password field even when it is the configured label', async () => {
    const captured: Captured = { projection: null }
    const links = await makeLinks(
      [{ _id: 'p1', categoria: 'c1', senha: 'hash', codigo: 'CN-1' }],
      captured,
    )

    const field = mirrorField({
      field: { _id: password._id, slug: 'senha' },
    })
    const c1 = parent('c1')
    await links.hydrate([field], [c1])

    expect(c1['produtos']).toEqual([{ _id: 'p1', codigo: 'CN-1' }])
    expect(password.format).toBe(FIELD_FORMAT.PASSWORD)
  })
})
