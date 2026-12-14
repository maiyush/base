import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { stores } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

import { ErrorLogMemoryRepository } from './error-log.memory.repository'
import ErrorLogMongoRepository from './error-log.mongo.repository'
import type {
  ErrorLogCriteria,
  ErrorLogEntry,
  ErrorLogRepository,
} from './error-log.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ErrorLogRepository =>
    getInstanceByToken<ErrorLogRepository>(ErrorLogMongoRepository),
  memory: (): ErrorLogRepository => new ErrorLogMemoryRepository(),
} satisfies Record<string, () => ErrorLogRepository>

const ALICE = '68b0000000000000000000a1'

const EVERYTHING: ErrorLogCriteria = { statuses: [], period: null }

const HOUR = 60 * 60 * 1000

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ErrorLogRepository (%s)',
  (_name, make) => {
    let errorLogs: ErrorLogRepository

    beforeEach(async () => {
      await stores.errorLogs.collection().deleteMany({})
      errorLogs = make()
    })

    async function seed(overrides: Partial<ErrorLogEntry> = {}): Promise<void> {
      await errorLogs.append({
        statusCode: 500,
        message: 'Erro interno do servidor',
        cause: 'SERVER_ERROR',
        method: 'POST',
        url: '/tables/clientes/rows',
        user: ALICE,
        errors: null,
        ...overrides,
      })
    }

    async function urls(criteria: ErrorLogCriteria): Promise<string[]> {
      const page = await errorLogs.pageMatching({
        criteria,
        sort: { url: 'asc' },
        skip: 0,
        limit: 50,
      })
      return page.map((log) => log.url)
    }

    async function onlyId(): Promise<string> {
      const [first] = await errorLogs.pageMatching({
        criteria: EVERYTHING,
        sort: {},
        skip: 0,
        limit: 1,
      })
      if (!first) throw new Error('no error log stored')
      return first._id
    }

    it('append then detail returns the entry, open', async () => {
      await seed({ errors: { email: 'E-mail inválido' }, statusCode: 422 })

      expect(await errorLogs.detail(await onlyId())).toMatchObject({
        statusCode: 422,
        message: 'Erro interno do servidor',
        cause: 'SERVER_ERROR',
        method: 'POST',
        url: '/tables/clientes/rows',
        errors: { email: 'E-mail inválido' },
        resolved: false,
        resolvedAt: null,
      })
    })

    it('detail and findById of an unknown id are null', async () => {
      expect(await errorLogs.detail('68b0000000000000000000ff')).toBeNull()
      expect(await errorLogs.findById('68b0000000000000000000ff')).toBeNull()
    })

    it('save writes the resolution, and reopening drops it', async () => {
      await seed()
      const id = await onlyId()
      const at = new Date('2026-10-16T12:00:00Z')

      const errorLog = await errorLogs.findById(id)
      errorLog?.resolve(at)
      if (errorLog) await errorLogs.save(errorLog)

      expect(await errorLogs.detail(id)).toMatchObject({
        resolved: true,
        resolvedAt: at,
      })

      const again = await errorLogs.findById(id)
      again?.reopen()
      if (again) await errorLogs.save(again)

      expect((await errorLogs.findById(id))?.snapshot()).toMatchObject({
        resolved: false,
        resolvedAt: null,
      })
    })

    it('pages by the given sort, with skip and limit', async () => {
      await seed({ url: '/c' })
      await seed({ url: '/a' })
      await seed({ url: '/b' })

      const page = await errorLogs.pageMatching({
        criteria: EVERYTHING,
        sort: { url: 'desc' },
        skip: 1,
        limit: 1,
      })

      expect(page.map((log) => log.url)).toEqual(['/b'])
      expect(await errorLogs.countMatching(EVERYTHING)).toBe(3)
    })

    it('statuses and the literal search narrow the list', async () => {
      await seed({ url: '/a', statusCode: 404, message: 'a.b' })
      await seed({ url: '/b', statusCode: 500, message: 'axb' })

      expect(await urls({ ...EVERYTHING, statuses: [404] })).toEqual(['/a'])
      expect(await urls({ ...EVERYTHING, search: 'A.B' })).toEqual(['/a'])
    })

    it('resolved: true lists the resolved, false the open', async () => {
      await seed({ url: '/open' })
      await seed({ url: '/done' })
      const [done] = await errorLogs.pageMatching({
        criteria: { ...EVERYTHING, search: '' },
        sort: { url: 'asc' },
        skip: 0,
        limit: 1,
      })
      const errorLog = await errorLogs.findById(done?._id ?? '')
      errorLog?.resolve(new Date())
      if (errorLog) await errorLogs.save(errorLog)

      expect(await urls({ ...EVERYTHING, resolved: true })).toEqual(['/done'])
      expect(await urls({ ...EVERYTHING, resolved: false })).toEqual(['/open'])
      expect(await urls(EVERYTHING)).toEqual(['/done', '/open'])
    })

    it('period holds both ends and ignores missing ones', async () => {
      await seed()
      const now = Date.now()

      expect(
        await errorLogs.countMatching({
          ...EVERYTHING,
          period: { from: new Date(now - HOUR), to: new Date(now + HOUR) },
        }),
      ).toBe(1)
      expect(
        await errorLogs.countMatching({
          ...EVERYTHING,
          period: { from: null, to: new Date(now - HOUR) },
        }),
      ).toBe(0)
    })

    it('stats split server and client failures and the slice from `since`', async () => {
      await seed({ statusCode: 500 })
      await seed({ statusCode: 502 })
      await seed({ statusCode: 404 })

      expect(
        await errorLogs.stats(EVERYTHING, new Date(Date.now() - HOUR)),
      ).toEqual({ total: 3, today: 3, server: 2, client: 1 })
      expect(
        (await errorLogs.stats(EVERYTHING, new Date(Date.now() + HOUR))).today,
      ).toBe(0)
    })
  },
)

describe('ErrorLogRepository (mongo) isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the error history of one environment is not read by the other', async () => {
    const { alpha, beta } = await makeIsolationPair()
    const errorLogs = getInstanceByToken<ErrorLogRepository>(
      ErrorLogMongoRepository,
    )
    const criteria: ErrorLogCriteria = { statuses: [], period: null }

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      errorLogs.append({
        statusCode: 500,
        message: 'Falha só de Alpha',
        cause: null,
        method: 'POST',
        url: '/tables/segredo-alpha/rows',
        user: alpha.member.user._id,
        errors: null,
      }),
    )

    const fromAlpha = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => errorLogs.countMatching(criteria),
    )
    expect(fromAlpha).toBe(1)

    const fromBeta = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () => errorLogs.countMatching(criteria),
    )
    expect(fromBeta).toBe(0)
  })
})
