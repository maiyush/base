import { left, right, FIELD_TYPE, ACCESS_DENIAL } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { UserFactory } from '#database/factories/user.factory'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RowNestedProjectionService from '#services/row-nested-projection/row-nested-projection.service'
import { provide } from '#tests/di-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

/**
 * `FieldVisibilityService.project` only removed the first-level keys
 * of the route table. The subfield of a FIELD_GROUP and the field of the related
 * row -- which belongs to **another** table, with its own bindings -- came out
 * whole, and the related row in the trash came along.
 */

const READER = 'leitor'
const TARGET_ID = '64f0000000000000000000c1'

/** Hides, for any reader, the slugs that start with `secreto`. */
const visibility = stubFieldVisibility(
  (input) => {
    const hidden = new Set<string>()
    if (input.isOwner || input.isAdministrator) return hidden
    for (const candidate of input.fields) {
      if (candidate.slug.startsWith('secreto')) hidden.add(candidate.slug)
    }
    return hidden
  },
  { deleteHidden: true },
)

function targetTable(owner: string): Table {
  return TableFactory.makeTable({
    _id: TARGET_ID,
    owner: UserFactory.makeUser({ _id: owner }),
    fields: [
      FieldFactory.makeField({ slug: 'nome', type: FIELD_TYPE.TEXT_SHORT }),
      FieldFactory.makeField({
        slug: 'secreto_alvo',
        type: FIELD_TYPE.TEXT_SHORT,
      }),
    ],
    groups: [],
  })
}

/** VIEW_ROW on the target table: granted unless `readable` is false. */
function permission(readable = true): ReturnType<typeof provide> {
  return provide(PermissionService, {
    ownOnlyFor: async () => {
      if (readable) return right(false)
      return left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
    },
  })
}

function service(
  owner = 'outra-pessoa',
  readable = true,
): RowNestedProjectionService {
  return configureServiceTest({
    service: RowNestedProjectionService,
    mocks: [
      provide(FieldVisibilityService, visibility),
      provide(TableRepository, {
        activeDetail: async (): Promise<Table> => targetTable(owner),
      }),
      permission(readable),
    ],
  })
}

const RELATION = FieldFactory.makeField({
  slug: 'cliente',
  type: FIELD_TYPE.RELATIONSHIP,
  relationship: {
    table: { _id: TARGET_ID, slug: 'clientes' },
    field: { _id: 'f', slug: 'nome' },
    order: 'asc',
  },
})

const GROUP = FieldFactory.makeField({
  slug: 'enderecos',
  type: FIELD_TYPE.FIELD_GROUP,
  group: { slug: 'enderecos' },
})

const ROOT = {
  fields: [RELATION, GROUP],
  groups: [
    {
      slug: 'enderecos',
      name: 'Endereços',
      fields: [
        FieldFactory.makeField({ slug: 'rua', type: FIELD_TYPE.TEXT_SHORT }),
        FieldFactory.makeField({
          slug: 'secreto_grupo',
          type: FIELD_TYPE.TEXT_SHORT,
        }),
      ],
      _schema: {},
    },
  ],
}

describe('row > projecao aninhada', () => {
  it('removes from the related row the field the target table hides', async () => {
    const row = { cliente: { _id: 'r1', nome: 'Ana', secreto_alvo: 'x' } }

    await service().project(row, {
      table: ROOT,
      context: 'detail',
      userId: READER,
    })

    expect(row.cliente).toEqual({ _id: 'r1', nome: 'Ana' })
  })

  it('applies to a list of related rows and removes the one in the trash', async () => {
    const rows = [
      {
        cliente: [
          { _id: 'r1', nome: 'Ana', secreto_alvo: 'x' },
          { _id: 'r2', nome: 'Bia', trashed: true },
        ],
      },
    ]

    await service().projectMany(rows, {
      table: ROOT,
      context: 'list',
      userId: READER,
    })

    expect(itemAt(rows, 0).cliente).toEqual([{ _id: 'r1', nome: 'Ana' }])
  })

  it('a single related row in the trash becomes null', async () => {
    const row = { cliente: { _id: 'r2', nome: 'Bia', trashed: true } }

    await service().project(row, {
      table: ROOT,
      context: 'detail',
      userId: READER,
    })

    expect(row.cliente).toBeNull()
  })

  it('the target table owner sees all of it', async () => {
    const row = { cliente: { _id: 'r1', nome: 'Ana', secreto_alvo: 'x' } }

    await service(READER).project(row, {
      table: ROOT,
      context: 'detail',
      userId: READER,
    })

    expect(row.cliente).toHaveProperty('secreto_alvo', 'x')
  })

  it('removes the hidden subfield from the group item', async () => {
    const row = {
      enderecos: [
        { rua: 'A', secreto_grupo: 'x' },
        { rua: 'B', secreto_grupo: 'y' },
      ],
    }

    await service().project(row, {
      table: ROOT,
      context: 'detail',
      userId: READER,
    })

    expect(row.enderecos).toEqual([{ rua: 'A' }, { rua: 'B' }])
  })

  it('a non-populated id stays as is', async () => {
    const id = new ObjectId()
    const row = { cliente: id }

    await service().project(row, {
      table: ROOT,
      context: 'detail',
      userId: READER,
    })

    expect(row.cliente).toBe(id)
  })

  // The populate crossed into the target table with no access check.
  it('keeps only the reference and its label when the reader cannot view the target rows', async () => {
    const rows = [
      {
        cliente: [
          { _id: 'r1', nome: 'Ana', secreto_alvo: 'x', telefone: '9' },
          { _id: 'r2', nome: 'Bia', telefone: '8' },
        ],
      },
    ]

    await service('outra-pessoa', false).projectMany(rows, {
      table: ROOT,
      context: 'list',
      userId: READER,
    })

    expect(itemAt(rows, 0).cliente).toEqual([
      { _id: 'r1', nome: 'Ana' },
      { _id: 'r2', nome: 'Bia' },
    ])
  })

  it('keeps the custom label parts, never a field the target hides', async () => {
    const custom = FieldFactory.makeField({
      slug: 'cliente',
      type: FIELD_TYPE.RELATIONSHIP,
      relationship: {
        table: { _id: TARGET_ID, slug: 'clientes' },
        field: { _id: 'f', slug: 'nome' },
        order: 'asc',
        customLabel: true,
        labelParts: [{ path: 'apelido' }, { path: 'secreto_alvo' }],
      },
    })
    const row = {
      cliente: {
        _id: 'r1',
        nome: 'Ana',
        apelido: 'Aninha',
        secreto_alvo: 'x',
        telefone: '9',
      },
    }

    await service('outra-pessoa', false).project(row, {
      table: { fields: [custom], groups: [] },
      context: 'detail',
      userId: READER,
    })

    expect(row.cliente).toEqual({ _id: 'r1', nome: 'Ana', apelido: 'Aninha' })
  })

  it('keeps the label for a reader who views the target rows', async () => {
    const row = { cliente: { _id: 'r1', nome: 'Ana' } }

    await service().project(row, {
      table: ROOT,
      context: 'detail',
      userId: READER,
    })

    expect(row.cliente).toEqual({ _id: 'r1', nome: 'Ana' })
  })

  it('a failed read of the target table rejects instead of skipping the projection', async () => {
    // A null table meant "no projection": the hidden field of the target went
    // out whole whenever the read failed.
    const failing = configureServiceTest({
      service: RowNestedProjectionService,
      mocks: [
        provide(FieldVisibilityService, visibility),
        provide(TableRepository, {
          activeDetail: async (): Promise<never> => {
            throw new Error('mongo down')
          },
        }),
        permission(),
      ],
    })
    const row = { cliente: { _id: 'r1', nome: 'Ana', secreto_alvo: 'x' } }

    await expect(
      failing.project(row, { table: ROOT, context: 'detail', userId: READER }),
    ).rejects.toThrow('mongo down')
  })
})

/**
 * Every row paid a `hiddenSlugs` (user + groups + permissions reads) per
 * FIELD_GROUP field: a 406-row Kanban with 3 groups took 13 s in production.
 */
describe('row > group visibility resolved once per call', () => {
  function counting(table: () => Table = () => targetTable('outra-pessoa')): {
    svc: RowNestedProjectionService
    stub: ReturnType<typeof stubFieldVisibility>
  } {
    const stub = stubFieldVisibility(
      (input) =>
        new Set(
          input.fields
            .map((candidate) => candidate.slug)
            .filter((slug) => slug.startsWith('secreto')),
        ),
      { deleteHidden: true },
    )
    const svc = configureServiceTest({
      service: RowNestedProjectionService,
      mocks: [
        provide(FieldVisibilityService, stub),
        provide(TableRepository, { activeDetail: async () => table() }),
        permission(),
      ],
    })
    return { svc, stub }
  }

  it('asks the group binding once for many rows, and still projects every row', async () => {
    const { svc, stub } = counting()
    const rows = Array.from({ length: 50 }, (_, i) => ({
      enderecos: [{ rua: `R${i}`, secreto_grupo: 'x' }],
    }))

    await svc.projectMany(rows, {
      table: { fields: [GROUP], groups: ROOT.groups },
      context: 'list',
      userId: READER,
    })

    expect(stub.contexts).toHaveLength(1)
    for (const row of rows)
      expect(row.enderecos[0]).not.toHaveProperty('secreto_grupo')
  })

  it('does not reuse a root group answer for a same-slug group of the related table', async () => {
    const target = TableFactory.makeTable({
      _id: TARGET_ID,
      owner: UserFactory.makeUser({ _id: 'outra-pessoa' }),
      fields: [GROUP],
      groups: [
        {
          slug: 'enderecos',
          name: 'Endereços',
          fields: [
            FieldFactory.makeField({
              slug: 'cep',
              type: FIELD_TYPE.TEXT_SHORT,
            }),
            FieldFactory.makeField({
              slug: 'secreto_cep',
              type: FIELD_TYPE.TEXT_SHORT,
            }),
          ],
          _schema: {},
        },
      ],
    })
    const { svc } = counting(() => target)
    const row = {
      enderecos: [{ rua: 'A', secreto_grupo: 'x' }],
      cliente: { _id: 'r1', enderecos: [{ cep: '1', secreto_cep: 'y' }] },
    }

    await svc.project(row, { table: ROOT, context: 'list', userId: READER })

    expect(row.enderecos).toEqual([{ rua: 'A' }])
    expect(row.cliente.enderecos).toEqual([{ cep: '1' }])
  })
})

/**
 * The listing removed hidden top-level fields from the predicates,
 * but every subfield of a visible group stayed filterable and searchable.
 */
describe('row > hidden group subfields as predicate paths', () => {
  it('lists the subfields the reader does not see as group paths', async () => {
    const paths = await service().hiddenGroupPaths({
      table: ROOT,
      context: 'list',
      userId: READER,
    })

    expect([...paths]).toEqual(['enderecos.secreto_grupo'])
  })

  it('hides nothing from the table owner', async () => {
    const paths = await service().hiddenGroupPaths({
      table: ROOT,
      context: 'list',
      userId: READER,
      isOwner: true,
    })

    expect(paths.size).toBe(0)
  })
})
