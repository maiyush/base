import type { Setting } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import type * as Undici from 'undici'
import { describe, expect, it, vi } from 'vitest'

import RepositoryAppListUseCase from '#extensions/core/modules/repository/apps/list/list.use-case'
import SettingService from '#services/setting/setting.service'
import type * as EnvModule from '#start/env'
import { provide } from '#tests/di-fixtures'
import {
  fakeLookup,
  provideOutbound,
  useOutboundMocks,
} from '#tests/outbound-fixtures'

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', () => ({ lookup: lookupMock }))

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

/** The flag the env reader gives; each case sets it. */
const flag = vi.hoisted(() => ({ allowPrivate: false }))
vi.mock('#start/env', async (importOriginal) => {
  const actual = await importOriginal<typeof EnvModule>()
  return {
    ...actual,
    Env: {
      ...actual.Env,
      get REPOSITORY_ALLOW_PRIVATE_ENDPOINT(): boolean {
        return flag.allowPrivate
      },
    },
  }
})

/**
 * The e2e publishes the catalogue from its own API, on loopback. The outbound
 * guard refuses it unless `REPOSITORY_ALLOW_PRIVATE_ENDPOINT` is on (TASKS 4.23).
 */
function catalog(): RepositoryAppListUseCase {
  return configureServiceTest({
    service: RepositoryAppListUseCase,
    mocks: [
      provide(SettingService, {
        current: (): Promise<Partial<Setting>> =>
          Promise.resolve({
            REPOSITORY_ENABLED: true,
            REPOSITORY_URL: 'http://127.0.0.1:3000',
          }),
      }),
      provideOutbound(),
    ],
  })
}

useOutboundMocks(lookupMock, fetchMock, fakeLookup())

describe('repository > catalog on a private address', () => {
  it('refuses it with the flag off, without calling the network', async () => {
    flag.allowPrivate = false

    const result = await catalog().execute({ locale: 'pt-BR' })

    expect(result.isLeft()).toBe(true)
    if (result.isLeft())
      expect(result.value.code).toBe('REPOSITORY_NOT_CONFIGURED')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fetches it with REPOSITORY_ALLOW_PRIVATE_ENDPOINT on', async () => {
    flag.allowPrivate = true
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )

    const result = await catalog().execute({ locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
