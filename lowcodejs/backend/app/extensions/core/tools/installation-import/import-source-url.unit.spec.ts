/// <reference types="vite/client" />
import { configureServiceTest } from 'fastify-decorators/testing'
import { MongoClient } from 'mongodb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import MongoSourceReaderService from '#extensions/core/tools/installation-import/source-reader.service'
import I18nService from '#services/i18n/i18n.service'
import { itemAt } from '#tests/item-fixtures'
import { fakeLookup, provideOutbound } from '#tests/outbound-fixtures'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = new I18nService().translator('pt-BR')

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

/**
 * The connection string comes from the operator and only went through a scheme test
 * (`/^mongodb(\+srv)?:\/\/.+/`), which says nothing about the target: a Mongo
 * inside the network, an internal service that speaks the protocol by accident, or a
 * host that only exists to confirm that the port opened -- everything passed.
 */

// From the container (`configureServiceTest`); without `useContainer`, because the spec
// uses `vi.mock`. The only dependency is the outbound guard, which runs for real.
const reader = configureServiceTest({
  service: MongoSourceReaderService,
  mocks: [provideOutbound()],
})

const open = (url: string): Promise<unknown> => reader.open(t, url, 'origem')

beforeEach(() => {
  lookupMock.mockImplementation(
    fakeLookup({ 'interno.example': '10.1.2.3' }, '93.184.216.34'),
  )
})

afterEach(() => {
  lookupMock.mockReset()
  vi.restoreAllMocks()
})

/**
 * What passes the guard cannot open a real connection in a unit spec.
 * The sentinel says "it reached the driver", which is exactly what these cases
 * want to prove.
 */
const DRIVER_REACHED = 'chegou ao driver'

function stubDriver(): void {
  vi.spyOn(MongoClient.prototype, 'connect').mockImplementation(() => {
    throw new Error(DRIVER_REACHED)
  })
}

describe('installation-import > source target', () => {
  it.each([
    ['loopback', 'mongodb://127.0.0.1:27017'],
    ['RFC 1918', 'mongodb://10.0.0.9:27017/base'],
    ['metadados de nuvem', 'mongodb://169.254.169.254:27017'],
    ['nome que resolve para interno', 'mongodb://interno.example:27017'],
  ])('refuses %s', async (_label, url) => {
    await expect(open(url)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_REJECTED',
    })
  })

  it.each([
    ['esquema http', 'http://exemplo.com'],
    ['esquema de arquivo', 'file:///etc/passwd'],
  ])('refuses %s', async (_label, url) => {
    await expect(open(url)).rejects.toMatchObject({
      code: 'IMPORT_SOURCE_REJECTED',
    })
  })

  it('rejects the replica set in which ONLY ONE of the hosts is internal', async () => {
    await expect(
      open('mongodb://publico.example:27017,10.0.0.9:27017/base'),
    ).rejects.toMatchObject({ code: 'IMPORT_SOURCE_REJECTED' })
  })

  it('deixa passar o replica set publico inteiro', async () => {
    stubDriver()

    await expect(
      open('mongodb://a.example:27017,b.example:27017/base'),
    ).rejects.toThrow(DRIVER_REACHED)
  })

  it('lets through the credential with @ before the host', async () => {
    stubDriver()

    await expect(
      open('mongodb://user:senha@publico.example:27017/base'),
    ).rejects.toThrow(DRIVER_REACHED)
  })
})

/**
 * The check before opening saw the declared host once, and the driver resolves
 * DNS again on each socket: a host with zero TTL answered public at the check and
 * internal at the connection (DNS rebinding), and the public SRV could point
 * inside. The client's `lookup` is what checks the IP at connection time.
 */
describe('installation-import > connection pinned to the approved target', () => {
  function captureClients(): MongoClient[] {
    const clients: MongoClient[] = []
    vi.spyOn(MongoClient.prototype, 'connect').mockImplementation(
      async function (this: MongoClient) {
        clients.push(this)
        return this
      },
    )
    vi.spyOn(MongoClient.prototype, 'close').mockResolvedValue(undefined)
    return clients
  }

  afterEach(async () => {
    await reader.closeAll()
    vi.useRealTimers()
  })

  it('the socket rejects the internal IP that DNS only returns at the connection', async () => {
    const clients = captureClients()
    await reader.open(t, 'mongodb://rebind.example:27017', 'origem')

    // The check already passed with the public IP; now DNS flips.
    lookupMock.mockResolvedValue([{ address: '169.254.169.254', family: 4 }])

    const lookup = itemAt(clients, 0).options.lookup
    expect(lookup).toBeTypeOf('function')
    const error = await new Promise<Error | null>((resolve) => {
      lookup?.('rebind.example', {}, (failure) => resolve(failure))
    })
    expect(error?.message).toContain('169.254.169.254')
  })

  it('an idle client closes when another opens, and the one reading stays', async () => {
    const clients = captureClients()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-24T10:00:00Z'))

    await reader.open(t, 'mongodb://parado.example:27017', 'origem')
    const lendo = await reader.open(
      t,
      'mongodb://lendo.example:27017',
      'origem',
    )

    // 16 minutes later: `lendo` has just read, `parado` has not.
    vi.setSystemTime(new Date('2026-09-24T10:16:00Z'))
    try {
      await lendo.countDocuments('qualquer')
    } catch {
      // O client e de mentira; o que importa e o uso ter sido registrado.
    }
    await reader.open(t, 'mongodb://novo.example:27017', 'origem')

    const [parado, ativo] = clients
    // `close` is spied on the prototype: what counts is who the `this` was.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the spy is the prototype one; only the `this` values recorded on it are read
    const closed = vi.mocked(MongoClient.prototype.close).mock.contexts
    expect(closed).toContain(parado)
    expect(closed).not.toContain(ativo)
  })
})

/**
 * Everything after `?` reached the driver as given. The query string
 * picks the auth mechanism (machine-credential workflows that send the host's
 * service-account or cloud identity token to the server), a proxy, and files
 * on the API's disk. Ordinary options keep working.
 */
describe('installation-import > connection string options', () => {
  it.each([
    ['OIDC machine credential', 'authMechanism=MONGODB-OIDC'],
    ['AWS machine credential', 'authMechanism=MONGODB-AWS'],
    ['Kerberos', 'authMechanism=GSSAPI'],
    [
      'mechanism properties',
      'authMechanismProperties=ENVIRONMENT:k8s,TOKEN_RESOURCE:x',
    ],
    ['proxy', 'proxyHost=10.0.0.9&proxyPort=1080'],
    ['file on the API disk', 'tlsCAFile=/etc/passwd'],
    ['client key file', 'tlsCertificateKeyFile=/app/.env'],
    ['case-insensitive key', 'AUTHMECHANISM=MONGODB-OIDC'],
  ])('refuses %s', async (_label, query) => {
    await expect(
      open(`mongodb://user:senha@publico.example:27017/base?${query}`),
    ).rejects.toMatchObject({ code: 'IMPORT_SOURCE_REJECTED' })
  })

  it('lets ordinary options and SCRAM through', async () => {
    stubDriver()

    await expect(
      open(
        'mongodb://user:senha@publico.example:27017/base?authSource=admin&authMechanism=SCRAM-SHA-256&tls=true&replicaSet=rs0&retryWrites=true&readPreference=secondaryPreferred',
      ),
    ).rejects.toThrow(DRIVER_REACHED)
  })
})
