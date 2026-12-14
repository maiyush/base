import type { User } from '@lowcodejs/shared'
import type { FastifyContextConfig } from 'fastify'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { PUBLIC_ROUTE } from '#core/controllers'
import { UserFactory } from '#database/factories/user.factory'
import WorkspaceHookService from '#hooks/workspace/workspace.service'
import SessionService from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

function hook(user: User | null): WorkspaceHookService {
  return configureServiceTest({
    service: WorkspaceHookService,
    mocks: [
      provide(WorkspaceLookupService, {
        findActiveBySlug: async (): Promise<null> => null,
      }),
      provide(SessionService, {
        userFromAccessCookie: async (): Promise<User | null> => user,
      }),
      provide(UserGroupAuthorityService, {}),
    ],
  })
}

/** The `code` the hook refused for an environment that does not exist. */
async function refusal(
  user: User | null,
  config: FastifyContextConfig,
): Promise<string | null> {
  let code: string | null = null
  await inRequest(
    {
      routeUrl: '/tables/paginated',
      headers: { 'x-workspace': 'ambiente-que-nao-existe' },
      config,
    },
    async (request) => {
      const refused = await hook(user).resolve(request)
      if (refused) code = refused.code
    },
  )
  return code
}

/**
 * A non-existent slug answered 404 before any authentication, and an existing
 * slug went on until the route 401: whoever was outside enumerated the
 * installation's environments just by swapping the header. On a route that requires a session, the
 * anonymous one now gets the same 401 in both cases.
 */
describe('WorkspaceHookService > missing environment', () => {
  it('an anonymous one on a route that requires a session gets the route 401, not the 404', async () => {
    expect(await refusal(null, {})).toBe('AUTHENTICATION_REQUIRED')
  })

  it('an authenticated account keeps getting 404', async () => {
    expect(await refusal(UserFactory.makeUser({ _id: 'u1' }), {})).toBe(
      'WORKSPACE_NOT_FOUND',
    )
  })

  it('a public route keeps getting 404: the public surface belongs to the environment', async () => {
    expect(await refusal(null, PUBLIC_ROUTE)).toBe('WORKSPACE_NOT_FOUND')
  })
})
