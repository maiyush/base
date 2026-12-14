import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { stores } from '#tests/stores-fixtures'

import { LoggerMemoryRepository } from './logger.memory.repository'
import LoggerMongoRepository from './logger.mongo.repository'
import type {
  LoggerAuditCriteria,
  LoggerEntry,
  LoggerRepository,
} from './logger.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): LoggerRepository =>
    getInstanceByToken<LoggerRepository>(LoggerMongoRepository),
  memory: (): LoggerRepository => new LoggerMemoryRepository(),
} satisfies Record<string, () => LoggerRepository>

const ALICE = '68b0000000000000000000a1'
const BOB = '68b0000000000000000000b2'

const EVERYTHING: LoggerAuditCriteria = {
  actions: null,
  objects: [],
  users: [],
  period: null,
}

const HOUR = 60 * 60 * 1000

describe.each(Object.entries(IMPLEMENTATIONS))(
  'LoggerRepository (%s)',
  (_name, make) => {
    let logs: LoggerRepository

    beforeEach(async () => {
      await stores.loggers.collection().deleteMany({})
      logs = make()
    })

    async function seed(overrides: Partial<LoggerEntry> = {}): Promise<void> {
      await logs.append({
        url: '/tables/clientes/rows',
        user: ALICE,
        action: LOGGER_ACTION_TYPE.CREATE,
        object: LOGGER_OBJECT_TYPE.ROW,
        object_id: 'row-1',
        content: { name: 'Fulano' },
        ...overrides,
      })
    }

    async function urls(
      criteria: LoggerAuditCriteria,
      sort: Readonly<Record<string, 'asc' | 'desc'>> = { url: 'asc' },
    ): Promise<string[]> {
      const page = await logs.pageMatching({
        criteria,
        sort,
        skip: 0,
        limit: 50,
      })
      return page.map((log) => log.url)
    }

    it('append then detail returns the stored entry', async () => {
      await seed({ url: '/menus', object: LOGGER_OBJECT_TYPE.MENU })
      const [listed] = await logs.pageMatching({
        criteria: EVERYTHING,
        sort: {},
        skip: 0,
        limit: 1,
      })

      const found = await logs.detail(listed?._id ?? '')

      expect(found).toMatchObject({
        url: '/menus',
        action: LOGGER_ACTION_TYPE.CREATE,
        object: LOGGER_OBJECT_TYPE.MENU,
        object_id: 'row-1',
        content: { name: 'Fulano' },
        creator: null,
        updater: null,
      })
    })

    it('detail of an unknown id is null', async () => {
      expect(await logs.detail('68b0000000000000000000ff')).toBeNull()
    })

    it('pages by the given sort, with skip and limit', async () => {
      await seed({ url: '/c' })
      await seed({ url: '/a' })
      await seed({ url: '/b' })

      const page = await logs.pageMatching({
        criteria: EVERYTHING,
        sort: { url: 'desc' },
        skip: 1,
        limit: 1,
      })

      expect(page.map((log) => log.url)).toEqual(['/b'])
      expect(await logs.countMatching(EVERYTHING)).toBe(3)
    })

    it('actions: only the listed ones, or all but the excepted', async () => {
      await seed({ url: '/create', action: LOGGER_ACTION_TYPE.CREATE })
      await seed({ url: '/view', action: LOGGER_ACTION_TYPE.VIEW })

      expect(
        await urls({
          ...EVERYTHING,
          actions: { kind: 'only', actions: [LOGGER_ACTION_TYPE.VIEW] },
        }),
      ).toEqual(['/view'])
      expect(
        await urls({
          ...EVERYTHING,
          actions: { kind: 'except', actions: [LOGGER_ACTION_TYPE.VIEW] },
        }),
      ).toEqual(['/create'])
      expect(
        await urls({ ...EVERYTHING, actions: { kind: 'only', actions: [] } }),
      ).toEqual([])
    })

    it('objects and users narrow the list', async () => {
      await seed({ url: '/a', object: LOGGER_OBJECT_TYPE.MENU, user: ALICE })
      await seed({ url: '/b', object: LOGGER_OBJECT_TYPE.ROW, user: BOB })

      expect(
        await urls({ ...EVERYTHING, objects: [LOGGER_OBJECT_TYPE.MENU] }),
      ).toEqual(['/a'])
      expect(await urls({ ...EVERYTHING, users: [BOB] })).toEqual(['/b'])
    })

    it('search matches url, object id, action or object, accent-insensitive', async () => {
      await seed({ url: '/tables/açaí/rows', object_id: null })
      await seed({ url: '/menus', object_id: 'xyz-42' })
      await seed({ url: '/users', object_id: null })

      expect(await urls({ ...EVERYTHING, search: 'acai' })).toEqual([
        '/tables/açaí/rows',
      ])
      expect(await urls({ ...EVERYTHING, search: 'XYZ' })).toEqual(['/menus'])
      expect(await logs.countMatching({ ...EVERYTHING, search: 'row' })).toBe(3)
    })

    it('objectId matches the id alone or inside a bulk list', async () => {
      await seed({ url: '/one', object_id: 'row-1' })
      await seed({ url: '/bulk', object_id: 'row-0,row-1,row-2' })
      await seed({ url: '/other', object_id: 'row-10' })

      expect(await urls({ ...EVERYTHING, objectId: 'row-1' })).toEqual([
        '/bulk',
        '/one',
      ])
    })

    it('period holds both ends and ignores missing ones', async () => {
      await seed()
      const now = Date.now()

      expect(
        await logs.countMatching({
          ...EVERYTHING,
          period: { from: new Date(now - HOUR), to: new Date(now + HOUR) },
        }),
      ).toBe(1)
      expect(
        await logs.countMatching({
          ...EVERYTHING,
          period: { from: new Date(now + HOUR), to: null },
        }),
      ).toBe(0)
      expect(
        await logs.countMatching({
          ...EVERYTHING,
          period: { from: null, to: null },
        }),
      ).toBe(1)
    })

    it('stats count the filter, the slice from `since` and each action', async () => {
      await seed({ action: LOGGER_ACTION_TYPE.CREATE })
      await seed({ action: LOGGER_ACTION_TYPE.CREATE })
      await seed({ action: LOGGER_ACTION_TYPE.DELETE })
      await seed({ action: LOGGER_ACTION_TYPE.VIEW, user: BOB })

      const criteria = { ...EVERYTHING, users: [ALICE] }

      expect(await logs.stats(criteria, new Date(Date.now() - HOUR))).toEqual({
        total: 3,
        today: 3,
        byAction: {
          [LOGGER_ACTION_TYPE.CREATE]: 2,
          [LOGGER_ACTION_TYPE.DELETE]: 1,
        },
      })
      expect(
        (await logs.stats(criteria, new Date(Date.now() + HOUR))).today,
      ).toBe(0)
    })
  },
)
