import { FIELD_VALIDATION, right } from '@lowcodejs/shared'
import type { Either, AccessDenial } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

/** The parent row of the group item specs, created by `u-1`. */
export const GROUP_ROW_ID = '00000000000000000000bb01'

/** The `qtd` an item may not have: the configured rule refuses it. */
export const GROUP_REFUSED_QTD = '13'

/**
 * `pedidos` with two FIELD_GROUP fields: `itens` (a required text `qtd` that
 * may not be `GROUP_REFUSED_QTD`, a password `senha`, a user `responsavel`
 * and a file `anexo`) and `notas`, which the visibility hides from everybody.
 */
export const GROUP_TABLE = TableFactory.makeTable({
  _id: 'tbl-pedidos',
  slug: 'pedidos',
  fields: [
    FieldFactory.makeFieldGroupField('itens', { _id: 'f-itens' }),
    FieldFactory.makeFieldGroupField('notas', { _id: 'f-notas' }),
  ],
  groups: [
    {
      slug: 'itens',
      name: 'Itens',
      fields: [
        FieldFactory.makeTextShortField({
          _id: 'f-qtd',
          slug: 'qtd',
          required: true,
          validations: [
            {
              rule: FIELD_VALIDATION.IS_NOT,
              config: { values: [GROUP_REFUSED_QTD] },
            },
          ],
        }),
        FieldFactory.makePasswordField({ _id: 'f-senha', slug: 'senha' }),
        FieldFactory.makeUserField({
          _id: 'f-responsavel',
          slug: 'responsavel',
        }),
        FieldFactory.makeFileField({ _id: 'f-anexo', slug: 'anexo' }),
      ],
      _schema: {},
    },
    { slug: 'notas', name: 'Notas', fields: [], _schema: {} },
  ],
})

export type GroupWorld = {
  /** The repositories in memory; the services over them are the real ones. */
  readonly memory: MemoryWorld
  /** Accounts whose UPDATE_ROW on the table is own-only (contributor). */
  readonly contributors: Set<string>
}

/**
 * Seeds `GROUP_TABLE` and its parent row, with `item-1` alive (`qtd` 2, a
 * stored password) and `item-2` in the trash.
 */
export function seedGroupWorld(
  memory: MemoryWorld = new MemoryWorld(),
): GroupWorld {
  memory.tables.seed(GROUP_TABLE)
  memory.rows.of('pedidos').push(
    makeRow({
      _id: GROUP_ROW_ID,
      creator: 'u-1',
      itens: [
        makeRow({ _id: 'item-1', qtd: '2', senha: 'hash:segredo' }),
        makeRow({ _id: 'item-2', qtd: '5', trashedAt: new Date(0) }),
      ],
    }),
  )
  return { memory, contributors: new Set<string>() }
}

/**
 * The collaborators every group item route shares over the memory world: the
 * own-only scope of the permission and the field visibility that cuts the
 * group, with `notas` hidden. `extra` goes last (a later mock wins).
 */
export function groupMocks(
  world: GroupWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): ServiceMock[] {
  return world.memory.mocks([
    provide(PermissionService, {
      ownOnlyFor: async (
        _table: unknown,
        actorUserId: string | undefined,
      ): Promise<Either<AccessDenial, boolean>> =>
        right(world.contributors.has(actorUserId ?? '')),
    }),
    provide(FieldVisibilityService, stubFieldVisibility(['notas'])),
    ...extra,
  ])
}

/** The group world whose rows fail every read: the route's own 500. */
export function failingGroupWorld(): GroupWorld {
  const rows = new (class extends RowMemoryRepository {
    override findOne(): Promise<never> {
      return Promise.reject(new Error('mongo down'))
    }
  })()
  return seedGroupWorld(new MemoryWorld({ rows }))
}

/** The items of the parent row as stored. */
export function storedItems(world: GroupWorld): unknown {
  return world.memory.rows.of('pedidos')[0]?.['itens']
}
