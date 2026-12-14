import type { Workspace } from '@lowcodejs/shared'
import type { FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import SessionService from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

import {
  WorkspaceHookContract,
  type WorkspaceHookRefusal,
} from './workspace.contract'

export const WORKSPACE_HEADER = 'x-workspace'

@Service()
export default class WorkspaceHookService implements WorkspaceHookContract {
  constructor(
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly session: SessionService,
    private readonly userGroup: UserGroupAuthorityService,
  ) {}

  /**
   * The header may arrive repeated; Fastify delivers an array in that case. Without
   * normalizing, `findOne` would receive an array and match any of the
   * values; a client could probe other people's slugs.
   */
  private slugFromHeader(request: FastifyRequest): string | null {
    const raw = request.headers[WORKSPACE_HEADER]

    if (Array.isArray(raw)) return raw[0]?.trim() || null
    if (typeof raw === 'string') return raw.trim() || null

    return null
  }

  async resolve(request: FastifyRequest): Promise<WorkspaceHookRefusal | null> {
    const slug = this.slugFromHeader(request)

    // Without a header the request operates the **installation**: the plane where the data
    // of whoever already used the system before environments existed lives. It is not an absence
    // of scope: the scoped models start filtering by `workspace: null`,
    // so nothing of any environment leaks here. What decides that is the `enter`
    // below, looking at `request.workspace`.
    if (!slug) return null

    // `Workspace` does not use the `ScopedCollection` scope, so this query runs
    // without a plane in the context on purpose: it is the one that finds out which plane it is.
    const workspace = await this.workspaceLookup.findActiveBySlug(slug)

    if (!workspace) {
      // An anonymous one on a route that requires a session gets the same 401 it would get
      // with an existing slug (the `AuthenticationMiddleware` one): the 404 came
      // before any authentication and enumerated the environments.
      if (await this.anonymousOnPrivateRoute(request)) {
        return { code: 'AUTHENTICATION_REQUIRED' }
      }

      return { code: 'WORKSPACE_NOT_FOUND' }
    }

    const refused = await this.participation(request, workspace)
    if (refused) return refused

    request.workspace = workspace
    return null
  }

  /**
   * The route requires a session and the request does not bring a valid one. A public route stays
   * out: the environment's public surface (form, file) answers
   * the real 404, because there the anonymous one is who should arrive.
   */
  private async anonymousOnPrivateRoute(
    request: FastifyRequest,
  ): Promise<boolean> {
    if (request.is404) return false
    if (request.routeOptions.config.public === true) return false

    return (await this.session.userFromAccessCookie(request)) === null
  }

  /**
   * Whoever has a session only enters the environment they take part in.
   *
   * The check lived only in `AuthenticationMiddleware`, which is **per route**,
   * while the scope is pinned here, **globally**. A route without the middleware
   * received the plane chosen by the header without anyone checking anything, and
   * the global hooks that run after this one (the content-disposition `/storage/`,
   * the error log) already operated inside it. The guard comes
   * to where the plane is decided: a single place, and before any consumer.
   *
   * **Without a session is not a denial.** An anonymous request with the header keeps entering
   * the environment: it is its public surface (a form with a `PUBLIC` binding,
   * a file served by URL). What changes is that an authenticated account no longer
   * reaches someone else's environment through any door.
   *
   * The installation MASTER enters any environment without membership; there
   * `request.membership` stays empty on purpose, so as not to invent a link
   * that does not exist. The same rule as the middleware.
   */
  private async participation(
    request: FastifyRequest,
    workspace: Workspace,
  ): Promise<WorkspaceHookRefusal | null> {
    // A missing, invalid, expired or refresh token counts the same as no
    // token: the request is anonymous, and what answers 401 is the route middleware,
    // if there is one.
    const user = await this.session.userFromAccessCookie(request)

    if (!user) return null

    const entry = await this.userGroup.enterWorkspace(workspace._id, user)

    if (entry.admitted) {
      request.membership = entry.membership
      return null
    }

    return { code: 'NOT_A_WORKSPACE_MEMBER' }
  }

  /**
   * From `enterWith` downwards the scoped models filter on their own.
   *
   * **No `await` here, nor `async` in the signature.** The
   * `AsyncLocalStorage` store holds from the current async context: if this
   * method yielded control before `enterWith`, the store would be born in a
   * child context and Fastify would resume the handler without it. That was the defect:
   * the installation path worked (it entered before any `await`) and
   * the environment one did not, because the slug lookup came first.
   */
  enter(request: FastifyRequest): void {
    if (!request.workspace) {
      TenantScope.enterInstallationScope()
      return
    }

    TenantScope.enterWorkspaceScope(request.workspace)
  }
}
