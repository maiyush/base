import { ROLE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { Response } from 'undici'
import { describe, expect, it } from 'vitest'

import { ImportTableSocketContract } from '#extensions/core/tools/tables-import-export/import-table-socket.contract'
import { ImportTableSocketFake } from '#extensions/core/tools/tables-import-export/import-table-socket.fake'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import SecretCryptoService from '#services/secret-crypto/secret-crypto.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { seedTable } from '#tests/table-fixtures'
import {
  exportedField,
  packageHeader,
  packagedTable,
} from '#tests/table-package-fixtures'
import { seedUser } from '#tests/user-fixtures'
import { seedSystemGroup } from '#tests/user-group-fixtures'

import RepositoryAppInstallUseCase from './install.use-case'

const MASTER = '0000000000000000000000a1'
const REGISTERED = '0000000000000000000000a2'
const CENTRAL = 'https://central.test/'
const CATALOG = `${CENTRAL}e/core/repository/catalog`
const PACKAGE = `${CENTRAL}arquivos/contatos.json`
const APP = '00000000000000000000ee01'

/** The `contatos` app package: one table with one row, no menu. */
function contacts(
  structure: Parameters<typeof packagedTable>[0]['structure'] = {},
): Record<string, unknown> {
  return {
    header: packageHeader({ exportType: 'full' }),
    tables: [
      packagedTable({
        slug: 'contatos',
        name: 'Contatos',
        structure: { fields: [exportedField()], ...structure },
        extra: { data: { totalRows: 1, rows: [{ titulo: 'Ana' }] } },
      }),
    ],
    menus: [],
  }
}

/**
 * A MASTER, a REGISTERED account, the repository on in the settings and a
 * central whose catalog publishes `APP` with its package at `fileUrl`.
 */
async function world(
  fileUrl = PACKAGE,
  tables?: TableMemoryRepository,
): Promise<MemoryWorld> {
  const w = new MemoryWorld({ tables })
  const master = await seedSystemGroup(w.userGroups, ROLE.MASTER)
  await seedUser(w.users, { id: MASTER, group: master })
  await seedUser(w.users, { id: REGISTERED })
  await w.settings.updateFor(null, {
    REPOSITORY_ENABLED: true,
    REPOSITORY_URL: CENTRAL,
  })
  w.outbound.respondJson(CATALOG, {
    data: [{ _id: APP, nome: 'Contatos', arquivo: [{ url: fileUrl }] }],
  })
  w.outbound.respondJson(PACKAGE, contacts())
  return w
}

function install(
  w: MemoryWorld,
  actorId = MASTER,
): ReturnType<RepositoryAppInstallUseCase['execute']> {
  return build(w).execute({ appId: APP, actor: actorOf(actorId) })
}

/**
 * The use-case over `w`. The settings are read through the real
 * `SettingService`, which opens the sealed secrets with the test key.
 */
function build(w: MemoryWorld): RepositoryAppInstallUseCase {
  return w.build(RepositoryAppInstallUseCase, [
    provide(
      SecretCryptoContract,
      configureServiceTest({ service: SecretCryptoService }),
    ),
    provide(ImportTableSocketContract, new ImportTableSocketFake()),
  ])
}

/** The package answers `respond()` instead of the app JSON. */
function answer(w: MemoryWorld, respond: () => Response): MemoryWorld {
  w.outbound.routes.set(PACKAGE, respond)
  return w
}

describe('repository > apps > install', () => {
  it('downloads the app package and imports it', async () => {
    const w = await world()

    const result = await install(w)

    expect(result.value).toMatchObject({
      slug: 'contatos',
      importedRows: 1,
      renamed: [],
    })
    expect(w.rows.of('contatos').map((row) => row.titulo)).toEqual(['Ana'])
  })

  it('renames a table whose slug is taken instead of refusing', async () => {
    const w = await world()
    seedTable(w.tables, { name: 'Contatos', slug: 'contatos' })

    const result = await install(w)

    expect(result.value).toMatchObject({
      renamed: [{ from: 'Contatos', to: 'Contatos 2' }],
    })
    expect(result.value).toMatchObject({ slug: 'contatos-2' })
  })

  it('passes the catalog refusal through', async () => {
    const w = await world()
    await w.settings.updateFor(null, { REPOSITORY_ENABLED: false })

    const result = await install(w)

    expect(result.value).toMatchObject({
      status: 503,
      code: 'REPOSITORY_DISABLED',
    })
  })

  it('answers 404 for an app the catalog does not publish', async () => {
    const w = await world()

    const result = await build(w).execute({
      appId: '00000000000000000000ee09',
      actor: actorOf(MASTER),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'REPOSITORY_APP_NOT_FOUND',
    })
  })

  it.each([
    ['an address that does not parse', 'nao e endereco'],
    ['a host the outbound guard refuses', 'https://interno.test/x.json'],
  ])('refuses %s, without downloading', async (_, fileUrl) => {
    const w = await world(fileUrl)
    w.outbound.blocked.add('interno.test')

    const result = await install(w)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'REPOSITORY_PACKAGE_URL_REJECTED',
    })
    expect(w.outbound.requests.map((request) => request.url)).toEqual([CATALOG])
  })

  it.each([
    [
      'answers an error status',
      (): Response => new Response('', { status: 500 }),
    ],
    [
      'drops the connection',
      (): Response => {
        throw new Error('ECONNRESET')
      },
    ],
  ])('answers 502 when the package %s', async (_, respond) => {
    const result = await install(answer(await world(), respond))

    expect(result.value).toMatchObject({
      status: 502,
      code: 'REPOSITORY_UNREACHABLE',
    })
  })

  it('answers 413 when the package declares more than the ceiling', async () => {
    const w = answer(
      await world(),
      () => new Response('{}', { headers: { 'content-length': '20971521' } }),
    )

    const result = await install(w)

    expect(result.value).toMatchObject({
      status: 413,
      code: 'REPOSITORY_PACKAGE_TOO_LARGE',
    })
  })

  it.each([
    ['is not JSON', (): Response => new Response('<html>')],
    ['is not a JSON object', (): Response => Response.json([1, 2])],
    [
      'is not a LowCodeJS package',
      (): Response => Response.json({ header: { platform: 'outra' } }),
    ],
  ])('answers 400 when the package %s', async (_, respond) => {
    const result = await install(answer(await world(), respond))

    expect(result.value).toMatchObject({
      status: 400,
      code: 'REPOSITORY_INVALID_PACKAGE',
    })
  })

  it('refuses a package that carries server-side code', async () => {
    const w = await world()
    w.outbound.respondJson(
      PACKAGE,
      contacts({
        methods: {
          onLoad: { code: null },
          beforeSave: { code: 'return 1' },
          afterSave: { code: null },
        },
      }),
    )

    const result = await install(w)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'REPOSITORY_PACKAGE_CARRIES_CODE',
    })
  })

  it('passes the import refusal through', async () => {
    const result = await install(await world(), REGISTERED)

    expect(result.value).toMatchObject({ status: 403 })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends TableMemoryRepository {
      override slugInUse(): Promise<never> {
        return Promise.reject(new Error('down'))
      }
    })()

    const result = await install(await world(PACKAGE, failing))

    expect(result.value).toMatchObject({
      status: 500,
      code: 'REPOSITORY_INSTALL_ERROR',
    })
  })
})
