import type * as DnsPromises from 'node:dns/promises'

import supertest from 'supertest'
import type * as Undici from 'undici'
import { Response } from 'undici'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  CENTRAL,
  pointAtCentral,
  REPOSITORY,
  resetRepository,
  stubNetwork,
} from '#tests/repository-api-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The catalog query goes through `http-outbound`, which resolves the host BEFORE
 * connecting. `central.example` is a reserved domain and does not resolve, so only
 * `lookup` is swapped, and only for it: the rest of the module stays the real one
 * (the Mongo driver resolves SRV through it).
 */
vi.mock('node:dns/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof DnsPromises>()

  return {
    ...actual,
    default: actual,
    lookup: async (
      hostname: string,
      options?: object,
    ): Promise<Array<{ address: string; family: number }>> => {
      if (hostname === 'central.example') {
        return [{ address: '93.184.216.34', family: 4 }]
      }
      return actual.lookup(hostname, { ...options, all: true })
    },
  }
})

/** The fake network: `safeFetch` uses undici's `fetch`, so that is what gets swapped. */
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

/**
 * The consumer side of the repository: `GET /apps` fetches the central's catalog and
 * hands it back normalized, saying why when the repository is off or unreachable.
 */
describe('E2E Repository Apps List', () => {
  beforeEach(async () => {
    await resetRepository()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fetchMock.mockReset()
  })

  function list(cookies: string[]): supertest.Test {
    return supertest(kernel.server)
      .get(`${REPOSITORY}/apps`)
      .set('Cookie', cookies)
  }

  it('GET /apps lists the central catalog; disabled or without an address, says why', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    await pointAtCentral(workspace._id)
    stubNetwork(fetchMock, `${CENTRAL}/storage/p.json`)

    const apps = await list(cookies)
    expect(apps.statusCode).toBe(200)
    // Normalized: only the published one with a file, as a list of apps.
    expect(apps.body.map((app: { id: string }) => app.id)).toEqual(['app-1'])

    await stores.settings
      .collection()
      .updateMany({}, { $set: { REPOSITORY_URL: null } })
    const unconfigured = await list(cookies)
    expect(unconfigured.statusCode).toBe(503)
    expect(unconfigured.body.code).toBe('REPOSITORY_NOT_CONFIGURED')

    await stores.settings
      .collection()
      .updateMany({}, { $set: { REPOSITORY_ENABLED: false } })
    const disabled = await list(cookies)
    expect(disabled.statusCode).toBe(503)
    expect(disabled.body.code).toBe('REPOSITORY_DISABLED')
  })

  it('GET /apps passes on the central installable; without the field, installable', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    await pointAtCentral(workspace._id)
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                _id: 'com-codigo',
                nome: 'Atas',
                status: ['published'],
                arquivo: [
                  { url: `${CENTRAL}/a.json`, originalName: 'a.json', size: 1 },
                ],
                installable: false,
                notInstallableReason: 'REPOSITORY_PACKAGE_CARRIES_CODE',
              },
              {
                _id: 'central-antiga',
                nome: 'Agenda',
                status: ['published'],
                arquivo: [
                  { url: `${CENTRAL}/b.json`, originalName: 'b.json', size: 1 },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    )

    const response = await list(cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body[0]).toMatchObject({
      id: 'com-codigo',
      installable: false,
      notInstallableReason: 'REPOSITORY_PACKAGE_CARRIES_CODE',
    })
    expect(response.body[1]).toMatchObject({
      id: 'central-antiga',
      installable: true,
    })
    expect(response.body[1].notInstallableReason).toBeUndefined()
  })

  it('GET /apps returns each app in the normalized shape; visitor 401; central down 502', async () => {
    const { cookies, workspace } = await createAuthenticatedUser()
    await pointAtCentral(workspace._id)
    stubNetwork(fetchMock, `${CENTRAL}/storage/p.json`)

    const apps = await list(cookies)
    const anonymous = await supertest(kernel.server).get(`${REPOSITORY}/apps`)
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }))
    const down = await list(cookies)

    expect(Object.keys(apps.body[0]).sort()).toEqual([
      'author',
      'category',
      'description',
      'fileUrl',
      'id',
      'installable',
      'name',
      'tables',
      'version',
    ])
    expect(anonymous.statusCode).toBe(401)
    expect(anonymous.body.code).toBe('AUTHENTICATION_REQUIRED')
    expect(down.statusCode).toBe(502)
    expect(down.body.code).toBe('REPOSITORY_UNREACHABLE')
  })
})
