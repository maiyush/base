import { text } from 'node:stream/consumers'

import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import { MENU_NOW, seedMenu } from '#tests/menu-fixtures'

import AdministratorMenuExportCsvUseCase from './export-csv.use-case'

function setup(menus: MenuMemoryRepository): AdministratorMenuExportCsvUseCase {
  const date = new DateFake(MENU_NOW)
  return configureServiceTest({
    service: AdministratorMenuExportCsvUseCase,
    mocks: [
      provide(MenuRepository, menus),
      provide(DateContract, date),
      provide(
        CsvExportService,
        new CsvExportService(new SlugService(date), date),
      ),
      provide(TableRepository, new TableMemoryRepository()),
    ],
  })
}

describe('menus > export-csv', () => {
  it('writes one row per live item, naming the parent', async () => {
    const menus = new MenuMemoryRepository()
    const parent = await seedMenu(menus, { name: 'Vendas', slug: 'vendas' })
    await seedMenu(menus, {
      name: 'Clientes',
      slug: 'clientes',
      parent: parent.id,
    })

    const result = await setup(menus).execute({ locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
    if (result.isRight()) {
      const csv = await text(result.value)
      expect(csv).toContain('Clientes')
      expect(csv).toMatch(/clientes.*Vendas/)
    }
  })
})
