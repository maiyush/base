import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import type { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import { cleanDatabase, createIsolatedPair } from '#tests/auth-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

import SocketAuthService from './socket-auth.service'

/**
 * The plan requested in the socket handshake.
 *
 * `handshake.auth` is **arbitrary JSON**: the client chooses the type, not only the
 * value. The field was annotated `string` and went straight to `findMembership`, which
 * builds `findOne({ workspace: <valor> })` — sending `{"$ne": null}` matched the
 * first membership of the account and the request was approved, with the operator travelling
 * into the authorization decision.
 *
 * The six frontend hooks always send the `_id` as a string, so requiring the
 * ObjectId shape does not refuse a legitimate client.
 */
describe('E2E Socket Handshake Plane', () => {
  // Resolved from the container, not built by hand: the dependencies of this service
  // change, and a `new` with the whole tree written here breaks the spec whenever
  // one of them gets an argument.
  function makeService(): SocketAuthService {
    return getInstanceByToken<SocketAuthService>(SocketAuthService)
  }

  beforeEach(async () => {
    await cleanDatabase()
  })

  it('a query operator in place of the id does not become a plan', async () => {
    const { alpha } = await createIsolatedPair('socket', [])
    const auth = makeService()

    const injected = await auth.resolvePlane(alpha.member.user._id, {
      $ne: null,
    })

    expect(injected).toBe('')
  })

  it('the id of another environment keeps falling into the installation', async () => {
    const { alpha, beta } = await createIsolatedPair('socket', [])
    const auth = makeService()

    const alheio = await auth.resolvePlane(
      alpha.member.user._id,
      beta.workspace._id,
    )

    expect(alheio).toBe('')
  })

  it('the own environment is accepted', async () => {
    const { alpha } = await createIsolatedPair('socket', [])
    const auth = makeService()

    const proprio = await auth.resolvePlane(
      alpha.member.user._id,
      alpha.workspace._id,
    )

    expect(proprio).toBe(alpha.workspace._id)
  })

  it('a value without an id shape falls into the installation without querying anything', async () => {
    const { alpha } = await createIsolatedPair('socket', [])
    const auth = makeService()

    for (const requested of [
      null,
      undefined,
      42,
      ['64f0000000000000000000aa'],
      { workspace: '64f0000000000000000000aa' },
      'nao-e-um-id',
      '',
    ]) {
      expect(await auth.resolvePlane(alpha.member.user._id, requested)).toBe('')
    }
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the socket handshake does not enter a plan without membership', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const auth = getInstanceByToken<SocketAuthContract>(SocketAuthService)

    const proprio = await auth.resolvePlane(
      alpha.member.user._id,
      alpha.workspace._id,
    )
    expect(proprio).toBe(alpha.workspace._id)

    // Asking for the neighbor plan falls into the installation, which is the default plan of
    // any request and delivers nothing of any environment.
    const alheio = await auth.resolvePlane(
      alpha.member.user._id,
      beta.workspace._id,
    )
    expect(alheio).toBe('')
  })
})
