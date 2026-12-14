import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

import type { ConnectionSavePayload } from './connection-store.service'
import MongoConnectionStoreService from './connection-store.service'

/**
 * The tool connects to a Mongo the body points at and reads from it: `source.collection`
 * is a free string, and the dry-run returns the raw documents. Pointing at the Mongo
 * of the installation itself and at the `users` collection returns password hashes and the
 * `url` with the credentials of the other connections.
 *
 * That required `MANAGE_TOOLS`, the same capability as the other four
 * tools: whoever only needed to clone a table had the same right. The gate of the
 * route lives in `connections/list/list.e2e.spec.ts`; the store's at-rest sealing
 * stays here, since no single route owns it.
 */
describe('E2E Installation Import Connections Controller', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  /**
   * The source URL (with its user:password) was written in clear
   * text: a dump or backup of the system database without the API's
   * environment handed over working credentials of other installations.
   */
  describe('source URL at rest', () => {
    const store = getInstanceByToken<MongoConnectionStoreService>(
      MongoConnectionStoreService,
    )
    const URL = 'mongodb://origem:senha-da-origem@origem.example:27017/admin'

    function payload(owner: string): ConnectionSavePayload {
      return {
        name: 'Origem',
        url: URL,
        systemDatabase: 'lowcodejs',
        dataDatabase: null,
        owner,
        capabilities: {
          hasWorkspaces: false,
          hasSeparateDataDatabase: false,
          hasNewPermissions: true,
          hasRelationshipDefinitions: true,
          migrationMarkers: [],
        },
      }
    }

    async function storedUrl(id: string): Promise<string> {
      const document = await orFail(
        stores.importConnections
          .collection()
          .findOne({ _id: id }, { includeHidden: true }),
      )
      return String(document.url)
    }

    beforeEach(async () => {
      await stores.importConnections.collection().deleteMany({})
    })

    it('stores the URL encrypted and resolves it back', async () => {
      const owner = new ObjectId().toString()

      const saved = await store.save(payload(owner))

      const raw = await storedUrl(saved._id)
      expect(raw).not.toContain('senha-da-origem')
      expect(raw.startsWith('enc:')).toBe(true)
      expect((await store.resolve(saved._id, owner))?.url).toBe(URL)
    })

    it('saving the same source again updates the same connection', async () => {
      const owner = new ObjectId().toString()

      const first = await store.save(payload(owner))
      const second = await store.save(payload(owner))

      expect(second._id).toBe(first._id)
    })

    it('a legacy clear-text connection still resolves and is sealed on the next save', async () => {
      const owner = new ObjectId().toString()
      const legacy = await stores.importConnections.create({
        ...payload(owner),
        lastTestedAt: null,
      })

      expect((await store.resolve(legacy._id, owner))?.url).toBe(URL)

      const saved = await store.save(payload(owner))
      expect(saved._id).toBe(legacy._id)
      expect(await storedUrl(legacy._id)).not.toContain('senha-da-origem')
    })
  })
})

/**
 * The authorization of the eleven routes in the API suite (TOOL-06 and TOOL-09):
 * without the capability 403, visitor 401 and tool disabled 404. Each route's own
 * 404 and 422 live in the `<action>.e2e.spec.ts` beside its use-case.
 */
describe('E2E Installation Import routes without a source', () => {
  const II = '/tools/installation-import'
  const MISSING = '507f1f77bcf86cd799439011'
  const URL = 'mongodb://origem:senha@origem.example:27017/?authSource=admin'

  beforeEach(async () => {
    await TenantScope.runInInstallationScope(() =>
      stores.extensionWorkspaceStates.collection().deleteMany({}),
    )
  })

  type Route = ['get' | 'post' | 'patch', string, object?]

  const ROUTES: Route[] = [
    ['get', `${II}/connections`],
    ['post', `${II}/connections`, { name: 'x', url: URL, systemDatabase: 'a' }],
    ['get', `${II}/connections/${MISSING}/tables`],
    ['get', `${II}/connections/${MISSING}/tables/x`],
    ['get', `${II}/jobs/${MISSING}`],
    ['get', `${II}/jobs/${MISSING}/report`],
    [
      'post',
      `${II}/plans`,
      { sourceConnectionId: MISSING, tables: [{ source: 'x' }] },
    ],
    ['get', `${II}/plans/${MISSING}`],
    ['patch', `${II}/plans/${MISSING}`, {}],
    ['post', `${II}/plans/${MISSING}/apply`],
    ['post', `${II}/plans/${MISSING}/dry-run`, {}],
  ]

  async function call(
    cookies: string[],
    [method, path, body]: Route,
  ): Promise<string> {
    const agent = supertest(kernel.server)
    const response = await agent[method](path).set('Cookie', cookies).send(body)
    return `${response.statusCode} ${response.body.code}`
  }

  it('without the capability 403 and visitor 401 on the eleven routes; disabled, 404 after the capability', async () => {
    const { cookies } = await createAuthenticatedUser()
    const common = await createAuthenticatedUserInGroup({
      groupSlug: 'importa-nada',
      groupName: 'Comum',
      permissionSlugs: [],
      email: 'importa-nada@lowcodejs.test',
    })

    const forbidden: string[] = []
    const anonymous: string[] = []
    for (const route of ROUTES) {
      forbidden.push(await call(common.cookies, route))
      anonymous.push(await call([], route))
    }
    await setExtensionEnabled({
      extensionId: 'installation-import',
      enabled: false,
    })
    const disabled: string[] = []
    for (const route of ROUTES) disabled.push(await call(cookies, route))
    const stillForbidden = await call(common.cookies, [
      'get',
      `${II}/connections`,
    ])

    expect(new Set(forbidden)).toEqual(new Set(['403 FORBIDDEN']))
    expect(new Set(anonymous)).toEqual(new Set(['401 AUTHENTICATION_REQUIRED']))
    expect(new Set(disabled)).toEqual(new Set(['404 EXTENSION_NOT_ACTIVE']))
    expect(stillForbidden).toBe('403 FORBIDDEN')
  })
})
