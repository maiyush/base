import type { AccessDenial } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import ExportMenuService from '#extensions/core/tools/tables-import-export/export-menu.service'
import TablesImportExportTableExportUseCase from '#extensions/core/tools/tables-import-export/tables/export/export.use-case'
import type { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MenuRepository } from '#repositories/menu/menu.repository'
import type { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import type { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import type { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'
import { seedUser } from '#tests/user-fixtures'

/** Who exports in the table export unit specs. */
export const EXPORT_ACTOR = 'u-1'

/** `salario` is the field the visibility hides; `anexo` holds files. */
export const EXPORT_CUSTOMERS = TableFactory.makeTable({
  _id: 'tbl-clientes',
  name: 'Clientes',
  slug: 'clientes',
  fields: [
    FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' }),
    FieldFactory.makeTextShortField({ _id: 'f-salario', slug: 'salario' }),
    FieldFactory.makeFileField({ _id: 'f-anexo', slug: 'anexo' }),
  ],
})

/** Points to `clientes`: exporting it alone leaves the relation behind. */
export const EXPORT_ORDERS = TableFactory.makeTable({
  _id: 'tbl-pedidos',
  name: 'Pedidos',
  slug: 'pedidos',
  fields: [
    FieldFactory.makeRelationshipField(
      {
        table: { _id: EXPORT_CUSTOMERS._id, slug: EXPORT_CUSTOMERS.slug },
        field: { _id: 'f-nome', slug: 'nome' },
        order: 'asc',
      },
      { slug: 'cliente' },
    ),
  ],
})

export type ExportWorld = {
  readonly tables: TableMemoryRepository
  readonly rows: RowMemoryRepository
  readonly menus: MenuMemoryRepository
  readonly users: UserMemoryRepository
}

/** Seeds both tables and the export actor; rows and menus stay empty. */
export async function seedExportWorld(
  world: ExportWorld,
): Promise<ExportWorld> {
  world.tables.seed(EXPORT_CUSTOMERS)
  world.tables.seed(EXPORT_ORDERS)
  await seedUser(world.users, { id: EXPORT_ACTOR })
  return world
}

/**
 * The real export use-case: the menu export over memory and the dynamic
 * collections in `RowMemoryRepository`. The permission answers `denial` (or
 * allows), the visibility hides `salario` and the row guard cuts nothing.
 */
export function exportUseCaseFor(
  world: ExportWorld,
  denial: AccessDenial | null = null,
): TablesImportExportTableExportUseCase {
  return configureServiceTest({
    service: TablesImportExportTableExportUseCase,
    mocks: [
      provide(RowRepository, world.rows),
      provide(
        ExportMenuService,
        configureServiceTest({
          service: ExportMenuService,
          mocks: [provide(MenuRepository, world.menus)],
        }),
      ),
      provide(FieldVisibilityService, stubFieldVisibility(['salario'])),
      // The real guard over an empty world: no plugin bound, every row allowed.
      provide(RowAccessGuardService, new MemoryWorld().rowAccessGuard()),
      provide(TableRepository, world.tables),
      provide(PermissionService, {
        authorize: async () => {
          if (denial) return { allowed: false, denial }
          return { allowed: true }
        },
      }),
      provide(UserRepository, world.users),
    ],
  })
}
