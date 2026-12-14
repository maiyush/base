import { MENU_ITEM_TYPE, ACCESS_DENIAL } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { seedMenu } from '#tests/menu-fixtures'
import type { ExportWorld } from '#tests/table-export-fixtures'
import {
  EXPORT_ACTOR,
  EXPORT_CUSTOMERS,
  exportUseCaseFor,
  seedExportWorld,
} from '#tests/table-export-fixtures'

function exportWorld(
  tables: TableMemoryRepository = new TableMemoryRepository(),
): Promise<ExportWorld> {
  return seedExportWorld({
    tables,
    rows: new RowMemoryRepository(),
    menus: new MenuMemoryRepository(),
    users: new UserMemoryRepository(),
  })
}

const PAYLOAD = {
  exportType: 'full',
  acknowledgeMissingRelationships: false,
  actor: actorOf(EXPORT_ACTOR),
} as const

describe('tables-import-export > tables > export', () => {
  it('exports structure, live rows and menus without the hidden field', async () => {
    const w = await exportWorld()
    w.rows.seed(
      'clientes',
      { _id: 'r-1', nome: 'Ana', salario: '9000', creator: EXPORT_ACTOR },
      { _id: 'r-2', nome: 'Bia', trashedAt: new Date(0) },
    )
    await seedMenu(w.menus, {
      name: 'Clientes',
      slug: 'clientes',
      type: MENU_ITEM_TYPE.TABLE,
      table: EXPORT_CUSTOMERS._id,
    })

    const result = await exportUseCaseFor(w).execute({
      ...PAYLOAD,
      slug: 'clientes',
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.header).toMatchObject({
      tableSlug: 'clientes',
      tablesCount: 1,
      menusCount: 1,
    })
    const [table] = result.value.tables
    expect(table?.structure?.fields.map((field) => field.slug)).toEqual([
      'nome',
      'anexo',
    ])
    expect(table?.data?.rows).toEqual([
      { _originalId: 'r-1', _originalCreator: EXPORT_ACTOR, nome: 'Ana' },
    ])
  })

  it('answers 400 without a table to export', async () => {
    const result = await exportUseCaseFor(await exportWorld()).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'TABLE_SLUG_REQUIRED',
    })
  })

  it('answers 404 naming the slugs that do not exist', async () => {
    const result = await exportUseCaseFor(await exportWorld()).execute({
      ...PAYLOAD,
      slugs: ['clientes', 'sumida'],
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
      errors: { slugs: 'sumida' },
    })
  })

  it('answers 400 when a related table is left out, until acknowledged', async () => {
    const useCase = exportUseCaseFor(await exportWorld())

    const refused = await useCase.execute({ ...PAYLOAD, slug: 'pedidos' })
    const acknowledged = await useCase.execute({
      ...PAYLOAD,
      slug: 'pedidos',
      acknowledgeMissingRelationships: true,
    })

    expect(refused.value).toMatchObject({
      status: 400,
      code: 'MISSING_RELATED_TABLES',
      errors: { missingTables: 'clientes' },
    })
    expect(acknowledged.isRight()).toBe(true)
  })

  // backend.md §4.6: a table the actor cannot see answers exactly like a
  // missing slug, and before the related-tables check, which would list the
  // relationships of the hidden table.
  it('answers a hidden table like a missing slug, before the related-tables check', async () => {
    const missing = await exportUseCaseFor(await exportWorld()).execute({
      ...PAYLOAD,
      slug: 'sumida',
    })
    const hidden = await exportUseCaseFor(
      await exportWorld(),
      ACCESS_DENIAL.TABLE_HIDDEN,
    ).execute({ ...PAYLOAD, slug: 'pedidos' })

    expect(missing.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
    })
    expect(hidden.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
      message: Reflect.get(Object(missing.value), 'message'),
      errors: { slugs: 'pedidos' },
    })
  })

  // Exporting a whole plane, the system picks the slugs, not the actor: a hidden
  // table refuses the package with 403 and names nothing (a 404 listing its slug
  // would give away the very table the actor cannot see).
  it('refuses a plane export with 403 and no slug when a table is hidden', async () => {
    const result = await exportUseCaseFor(
      await exportWorld(),
      ACCESS_DENIAL.TABLE_HIDDEN,
    ).execute({ ...PAYLOAD, slug: 'pedidos', planeExport: true })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'INSUFFICIENT_PERMISSIONS',
    })
    expect(JSON.stringify(result.value)).not.toContain('pedidos')
  })

  it('answers 403 for a visible table without permission, before the related-tables check', async () => {
    const result = await exportUseCaseFor(
      await exportWorld(),
      ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS,
    ).execute({ ...PAYLOAD, slug: 'pedidos' })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'INSUFFICIENT_PERMISSIONS',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends TableMemoryRepository {
      override activeDetailBySlug(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await exportUseCaseFor(await exportWorld(failing)).execute({
      ...PAYLOAD,
      slug: 'clientes',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'EXPORT_TABLE_ERROR',
    })
  })
})
