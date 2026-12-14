import { USER_STATUS } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { provide } from '#tests/di-fixtures'
import { seedUser, userMocks } from '#tests/user-fixtures'

import DashboardStatsShowUseCase from './show.use-case'

const NOW = new Date('2026-10-16T12:00:00Z')

/**
 * The record count of each table, by id; a table missing here has no
 * compilable schema, and the count refuses it like the real store would.
 */
type Records = Readonly<Record<string, number>>

function rowsOf(records: Records): object {
  return {
    countLive: async (table: Table): Promise<number> => {
      const count = records[table._id]
      if (count === undefined) throw new Error('schema nao compila')
      return count
    },
  }
}

type World = {
  readonly tables: TableMemoryRepository
  readonly users: UserMemoryRepository
}

function setup(
  world: World,
  records: Records = {},
  memberIds: ReadonlyArray<string> | null = null,
): DashboardStatsShowUseCase {
  return configureServiceTest({
    service: DashboardStatsShowUseCase,
    mocks: [
      ...userMocks(world.users, { memberIds }),
      provide(TableRepository, world.tables),
      provide(RowRepository, rowsOf(records)),
    ],
  })
}

async function seeded(): Promise<World> {
  const tables = new TableMemoryRepository()
  tables.seed(
    TableFactory.makeTable({ _id: 'tbl-1', name: 'Clientes', createdAt: NOW }),
  )
  tables.seed(
    TableFactory.makeTable({ _id: 'tbl-2', name: 'Pedidos', createdAt: NOW }),
  )
  const users = new UserMemoryRepository()
  await seedUser(users, { id: 'u-ativo', name: 'Ana' })
  await seedUser(users, {
    id: 'u-inativo',
    name: 'Bia',
    status: USER_STATUS.INACTIVE,
  })
  return { tables, users }
}

describe('dashboard > stats > show', () => {
  // `lastMonths` reads the wall clock: stopped, so the month buckets never
  // race midnight (_doc-lib/vitest.md#mocking/dates).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('counts tables, accounts and the records of every table', async () => {
    const world = await seeded()

    const result = await setup(world, { 'tbl-1': 3, 'tbl-2': 4 }).execute({
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.totals).toEqual({
      tables: 2,
      users: 2,
      records: 7,
      activeUsers: 1,
    })
    expect(result.value.usersByStatus.map((s) => s.value)).toEqual([1, 1])
    expect(result.value.tablesPerMonth).toHaveLength(6)
    expect(result.value.tablesPerMonth.at(-1)?.tables).toBe(2)
    expect(result.value.recentActivity).toHaveLength(4)
  })

  it('a table without a compilable schema counts zero records', async () => {
    const world = await seeded()

    const result = await setup(world, { 'tbl-1': 5 }).execute({
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.totals.records).toBe(5)
  })

  it('inside a workspace counts only its members', async () => {
    const world = await seeded()

    const result = await setup(world, {}, ['u-inativo']).execute({
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.totals.users).toBe(1)
    expect(result.value.totals.activeUsers).toBe(0)
    const names = result.value.recentActivity
      .filter((activity) => activity.type === 'user_created')
      .map((activity) => activity.description)
    expect(names).toEqual(['Usuário "Bia" cadastrado'])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const world = await seeded()
    const failing = new (class extends TableMemoryRepository {
      override listActiveNewestFirst(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup({ ...world, tables: failing }).execute({
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'DASHBOARD_STATS_ERROR',
    })
  })
})
