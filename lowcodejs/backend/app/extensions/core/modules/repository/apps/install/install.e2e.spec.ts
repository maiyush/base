import type * as DnsPromises from 'node:dns/promises'

import supertest from 'supertest'
import type * as Undici from 'undici'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import {
  CENTRAL,
  REPOSITORY,
  resetRepository,
  stubNetwork,
} from '#tests/repository-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  exportedField,
  packagedTable,
  packageHeader,
} from '#tests/table-package-fixtures'

/**
 * The catalog query goes through `http-outbound`, which resolves the host BEFORE
 * connecting. `central.example` is a reserved domain and does not resolve, so the
 * spec must say where it points -- otherwise the catalog falls as
 * "host does not resolve" and none of these cases reaches what it wants to test.
 *
 * Only `lookup` is swapped, and only for these hosts: the rest of the module stays the
 * real one (the Mongo driver resolves SRV through it).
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
      // Public until the catalogue went out, loopback after it: the
      // DNS-rebinding shape.
      if (hostname === 'rebind.example') {
        if (fetchMock.mock.calls.length === 0) {
          return [{ address: '93.184.216.34', family: 4 }]
        }
        return [{ address: '127.0.0.1', family: 4 }]
      }
      return actual.lookup(hostname, { ...options, all: true })
    },
  }
})

/**
 * The fake network. `safeFetch` uses undici's `fetch` (and the `Agent` that
 * pins the connection to the approved IP), so that is what gets swapped.
 */
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

/**
 * Installing an "app" from the catalog is importing a package downloaded from a
 * third-party installation. The package address came from the remote catalog and went
 * straight to `fetch`, and the package went straight to the importer with `methods` inside.
 */
describe('E2E Repository Apps Install', () => {
  beforeEach(async () => {
    await resetRepository()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fetchMock.mockReset()
  })

  /** A package without method code: a table with one field. */
  function cleanPackage(): Record<string, unknown> {
    return {
      header: packageHeader(),
      tables: [
        packagedTable({
          slug: 'app-reservas',
          name: 'App Reservas',
          structure: { fields: [exportedField()] },
        }),
      ],
      menus: [],
    }
  }

  function install(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post(`${REPOSITORY}/install`)
      .set('Cookie', cookies)
      .send(body)
  }

  /**
   * Installing is importing a package through `ImportTableUseCase`. With `MANAGE_TOOLS`
   * -- which since migration 53 is only administering the extension registry -- the
   * route created tables without the capability the import route requires.
   */
  it('refuses to install without USE_TABLE_IMPORT_EXPORT, even with MANAGE_TOOLS', async () => {
    const operator = await createAuthenticatedUserInGroup({
      groupSlug: 'operador-extensoes',
      groupName: 'Operador de extensões',
      permissionSlugs: ['MANAGE_TOOLS'],
      email: 'operador-extensoes@lowcodejs.test',
    })
    stubNetwork(fetchMock, `${CENTRAL}/pacote.json`)

    const response = await install(operator.cookies, { appId: 'app-1' })

    expect(response.statusCode).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(
      await stores.tables.collection().countDocuments({ slug: 'app-tabela' }),
    ).toBe(0)
  })

  it('with USE_TABLE_IMPORT_EXPORT the install gets past the guard', async () => {
    const importer = await createAuthenticatedUserInGroup({
      groupSlug: 'importador-apps',
      groupName: 'Importador de apps',
      permissionSlugs: ['USE_TABLE_IMPORT_EXPORT'],
      email: 'importador-apps@lowcodejs.test',
    })
    // The group member enters the plane of the test environment, which reads the
    // environment's Setting, and not the installation's that `beforeEach` points at the
    // central. Without this the catalog went out to the default, real address: the case only
    // passed with DNS, and the outbound guard refused the host without network.
    await stores.settings
      .collection()
      .updateOne(
        { workspace: importer.workspace._id },
        { $set: { REPOSITORY_ENABLED: true, REPOSITORY_URL: CENTRAL } },
        { upsert: true },
      )
    stubNetwork(fetchMock, `${CENTRAL}/pacote.json`)

    const response = await install(importer.cookies, { appId: 'app-1' })

    // Reaches the use-case: the stub package carries code and is refused there, and not
    // at the guard.
    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('REPOSITORY_PACKAGE_CARRIES_CODE')
  })

  it('refuses a catalog package that carries server code', async () => {
    const { cookies } = await createAuthenticatedUser()
    stubNetwork(fetchMock, `${CENTRAL}/pacote.json`)

    const response = await install(cookies, { appId: 'app-1' })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('REPOSITORY_PACKAGE_CARRIES_CODE')
    expect(
      await stores.tables.collection().countDocuments({ slug: 'app-tabela' }),
    ).toBe(0)
  })

  it('refuses a package address pointing to the internal network', async () => {
    const { cookies } = await createAuthenticatedUser()
    stubNetwork(fetchMock, 'http://169.254.169.254/latest/meta-data/')

    const response = await install(cookies, { appId: 'app-1' })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('REPOSITORY_PACKAGE_URL_REJECTED')
  })

  /**
   * A package on the configured origin skipped the outbound guard
   * and was fetched with `allowPrivate`, unpinned, so a host that resolved
   * public for the catalogue could resolve to loopback for the download.
   */
  it('guards the package download on the configured origin too', async () => {
    const { cookies } = await createAuthenticatedUser()
    const origin = 'https://rebind.example'
    await stores.settings
      .collection()
      .updateMany({}, { $set: { REPOSITORY_URL: origin } })
    stubNetwork(fetchMock, `${origin}/latest/meta-data/`)

    const response = await install(cookies, { appId: 'app-1' })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('REPOSITORY_PACKAGE_URL_REJECTED')
    // Only the catalogue went out; the download never reached the network.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('POST /install validates the body and refuses the visitor before the network', async () => {
    const { cookies } = await createAuthenticatedUser()
    stubNetwork(fetchMock, `${CENTRAL}/pacote.json`)

    const anonymous = await supertest(kernel.server)
      .post(`${REPOSITORY}/install`)
      .send({ appId: 'x' })
    const empty = await install(cookies, {})
    const blank = await install(cookies, { appId: '   ' })
    const longJob = await install(cookies, {
      appId: 'x',
      jobId: 'j'.repeat(101),
    })
    const noBody = await supertest(kernel.server)
      .post(`${REPOSITORY}/install`)
      .set('Cookie', cookies)
      .set('Content-Type', 'application/json')
      .send('')

    expect(`${anonymous.statusCode} ${anonymous.body.code}`).toBe(
      '401 AUTHENTICATION_REQUIRED',
    )
    for (const response of [empty, blank, longJob]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
    expect(`${noBody.statusCode} ${noBody.body.code}`).toBe(
      // The error handler translates Fastify's FST_ERR_CTP_EMPTY_JSON_BODY.
      '400 INVALID_PARAMETERS',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('POST /install: app outside the catalog 404; the clean package becomes a table of the actor and the second time renames', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    stubNetwork(fetchMock, `${CENTRAL}/pacote.json`, cleanPackage())

    const missing = await install(cookies, { appId: 'nao-existe' })
    const first = await install(cookies, { appId: 'app-1' })
    const again = await install(cookies, { appId: 'app-1' })
    const table = await stores.tables
      .collection()
      .findOne({ slug: 'app-reservas' })

    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 REPOSITORY_APP_NOT_FOUND',
    )
    expect(first.statusCode).toBe(201)
    expect(first.body).toMatchObject({
      tableId: expect.any(String),
      slug: 'app-reservas',
      importedFields: expect.any(Number),
      renamed: [],
    })
    expect(String(table?.owner)).toBe(user._id)
    expect(table?.methods?.beforeSave?.code ?? null).toBeNull()
    expect(again.statusCode).toBe(201)
    expect(again.body.renamed).toEqual([
      { from: 'App Reservas', to: expect.stringMatching(/^App Reservas /) },
    ])
  })
})
