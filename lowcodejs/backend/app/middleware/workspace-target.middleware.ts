import { WORKSPACE_TARGET } from '@lowcodejs/shared'
import { getInstanceByToken, Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { TenantScope } from '#core/tenant-scope'
import HTTPException from '#exceptions/http.exception'
import WorkspacePolicy from '#policies/workspace.policy'
import { ObjectIds } from '#repositories/shared/object-id'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

import type { RequestHook } from './authentication.middleware'
import { AuthenticationMiddleware } from './authentication.middleware'

/**
 * **Target** guard of the `/workspaces/:_id/...` routes.
 *
 * `PermissionMiddleware.hook(MANAGE_WORKSPACE)` answers a smaller question than it
 * seems: "does whoever is asking have this capability **in the current plane**?". The current
 * plane comes from the `x-workspace` header, and the environment the route is going to change comes
 * from the URL `:_id`, two independent values.
 *
 * Without crossing the two, the Master of environment A sets `x-workspace: A` (where they have the
 * capability), points the URL at B and administers B: renames it, lists the members,
 * removes whoever they want and invites themselves in with B's Master group. A
 * complete account takeover between customers of the same installation.
 *
 * This guard closes that: the target needs to be the current plane itself. The exception
 * is the **instance** MASTER, who administers any environment by definition:
 * ToolJet's Super Admin / Budibase's Org Admin.
 */
@Service()
export class WorkspaceTargetMiddleware {
  constructor(
    private readonly authentication: AuthenticationMiddleware,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly policy: WorkspacePolicy,
    private readonly i18n: I18nService,
  ) {}

  /** The URL `:_id`, when it arrived as text. */
  private targetOf(params: unknown): string | undefined {
    if (typeof params !== 'object' || params === null) return undefined
    if (!('_id' in params) || typeof params._id !== 'string') return undefined
    return params._id
  }

  handle(): RequestHook {
    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      // The user is only read after validating the target: 400/404 before
      // any account query.
      const userId = this.authentication.requireUserId(request)

      const target = this.targetOf(request.params)

      if (!target) {
        throw HTTPException.BadRequest(
          t('http.workspace_target_missing'),
          'WORKSPACE_TARGET_MISSING',
        )
      }

      // An archived environment is not a target: inviting, changing a group or listing a member
      // there created an active link in an environment nobody reaches. Outside
      // every plane because the target may be an environment other than the current one.
      // A malformed id goes on: the controller validator answers 422.
      if (ObjectIds.isObjectId(target)) {
        const workspace = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
          this.workspaces.activeDetail(target),
        )
        const user = await this.users.findActiveView(userId)

        const decision = await this.policy.target(user, workspace)
        if (decision === WORKSPACE_TARGET.ALLOWED) return
        if (decision === WORKSPACE_TARGET.HIDDEN)
          throw HTTPException.NotFound(
            t('common.workspace_not_found'),
            'WORKSPACE_NOT_FOUND',
          )
        throw this.mismatch(t)
      }

      // A malformed id names no environment: only the instance MASTER
      // goes on until the validator 422, as before.
      const user = await this.users.findActiveView(userId)
      if (await this.userGroup.isMaster(user)) return

      throw this.mismatch(t)
    }
  }

  private mismatch(t: Translate): HTTPException {
    return HTTPException.Forbidden(
      t('http.workspace_target_mismatch'),
      'WORKSPACE_TARGET_MISMATCH',
    )
  }

  /** Adapter for the route decorator; see `ai-access.middleware.ts`. */
  static hook(): RequestHook {
    return getInstanceByToken(WorkspaceTargetMiddleware).handle()
  }
}
