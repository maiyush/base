import { EXTENSION_TABLE_SCOPE_MODE, FIELD_TYPE } from '@lowcodejs/shared'
import type { ExtensionTableScope } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import { seedExtension } from '#tests/extension-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import RegisterIpRowIpRegisterUseCase from './register.use-case'

/**
 * `acessos` has the `ip` text field; `sem-ip` has none, and `ip-data` has an
 * `ip` of type DATE. `r-1` (of `u-1`) lives in each of them.
 */
function world(
  tables?: TableMemoryRepository,
  scope: ExtensionTableScope = {
    mode: EXTENSION_TABLE_SCOPE_MODE.ALL,
    tableIds: [],
  },
): MemoryWorld {
  const w = new MemoryWorld({ tables })
  seedExtension(w.extensions, {
    extensionId: 'register-ip',
    enabled: true,
    tableScope: scope,
  })
  w.tables.seed(
    TableFactory.makeTable({
      slug: 'acessos',
      fields: [FieldFactory.makeTextShortField({ slug: 'ip' })],
    }),
  )
  w.tables.seed(TableFactory.makeTable({ slug: 'sem-ip', fields: [] }))
  w.tables.seed(
    TableFactory.makeTable({
      slug: 'ip-data',
      fields: [FieldFactory.makeField({ slug: 'ip', type: FIELD_TYPE.DATE })],
    }),
  )
  for (const slug of ['acessos', 'sem-ip', 'ip-data'])
    w.rows.of(slug).push(makeRow({ _id: 'r-1', creator: 'u-1' }))
  return w
}

function setup(w: MemoryWorld): RegisterIpRowIpRegisterUseCase {
  return w.build(RegisterIpRowIpRegisterUseCase)
}

const PAYLOAD = {
  slug: 'acessos',
  rowId: 'r-1',
  ip: '203.0.113.7',
  actor: actorOf('u-1'),
  __ownOnly: false,
}

function ipOf(w: MemoryWorld): unknown {
  return w.rows.of('acessos')[0]?.['ip']
}

describe('register-ip > row-ips > register', () => {
  it('writes the client ip on the row', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toEqual({ ip: '203.0.113.7' })
    expect(ipOf(w)).toBe('203.0.113.7')
  })

  it('answers 400 for an ip the proxy did not resolve, and writes nothing', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, ip: '8.8.8.8, x' })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CLIENT_IP_UNRESOLVED',
    })
    expect(ipOf(w)).toBeUndefined()
  })

  it.each([
    ['without the ip field', 'sem-ip'],
    ['whose ip field is not text', 'ip-data'],
  ])('answers 400 for a table %s', async (_, slug) => {
    const result = await setup(world()).execute({ ...PAYLOAD, slug })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'IP_FIELD_NOT_FOUND',
    })
  })

  it.each([
    ['none', { mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] }],
    [
      'specific without the table',
      { mode: EXTENSION_TABLE_SCOPE_MODE.SPECIFIC, tableIds: ['outra'] },
    ],
  ])(
    'answers 403 for a table outside the plugin scope (%s)',
    async (_, scope) => {
      const w = world(undefined, scope)

      const result = await setup(w).execute(PAYLOAD)

      expect(result.value).toMatchObject({
        status: 403,
        code: 'EXTENSION_NOT_IN_TABLE_SCOPE',
      })
      expect(ipOf(w)).toBeUndefined()
    },
  )

  it('answers 403 when a contributor writes on a row of someone else', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(ipOf(w)).toBeUndefined()
  })

  it('answers 404 ROW_NOT_FOUND, as a missing row, to a contributor who cannot read the row', async () => {
    const w = world()
    w.restrictRows().hidden.add('r-1')

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(ipOf(w)).toBeUndefined()
  })

  it('answers the guard refusal, and writes nothing', async () => {
    const w = world()
    w.restrictRows().denied.set('r-1', 'Somente leitura')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403 })
    expect(ipOf(w)).toBeUndefined()
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { rowId: 'r-9' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends TableMemoryRepository {
      override activeDetailBySlug(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(world(failing)).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'REGISTER_IP_ERROR',
    })
  })
})
