import { AREA_CAPABILITY } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

/**
 * Who can act on an account (`backend.md` §4.6): the per-record rule,
 * `(actor, target)`, called in the use-case (`backend-fastify.md` §3).
 *
 * The privilege of each side comes from the server's group closure
 * (`UserGroupAuthority`), never from the JWT `role`, which only reflects the main
 * group. A protected account requires a MASTER actor; the two yardsticks coexist:
 * editing and sending to the trash protect MASTER and ADMINISTRATOR, deleting for
 * good protects only MASTER.
 */
@Service()
export default class UserPolicy {
  constructor(
    private readonly authority: UserGroupAuthorityService,
    private readonly workspaceLookup: WorkspaceLookupService,
  ) {}

  /**
   * Editing the account. Inside an environment, besides the protected account, the target cannot
   * have there a capability the actor does not have: the ADMINISTRATOR of an environment
   * does not edit its MASTER.
   */
  async update(actor: User | null, target: User | null): Promise<boolean> {
    if (!(await this.unlessPrivileged(actor, target))) return false
    return this.notAboveActorInWorkspace(actor, target)
  }

  /**
   * Changing the account password, e-mail or status. The account is global to the installation:
   * the same password opens all of its environments. Inside an environment
   * `MANAGE_USERS` comes from the membership, and whoever administered an environment took over
   * a member's account and, with it, their access in the other environments.
   *
   * Whoever manages users in the installation (MASTER passes) always changes; the
   * own account too. Whoever only manages users in the environment changes that of
   * whoever **only** exists in it: a member of no other environment and without installation
   * authority above REGISTERED. The rule of the target above the actor in the
   * environment stays in `update`.
   */
  async updateCredentials(
    actor: User | null,
    target: User | null,
  ): Promise<boolean> {
    const workspaceId = TenantScope.currentWorkspaceId()
    if (!workspaceId) return true
    if (!target) return false
    if (actor?._id === target._id) return true
    if (await this.managesInstallationUsers(actor)) return true

    if (await this.workspaceLookup.isMemberElsewhere(target._id, workspaceId))
      return false
    return !(await this.authority.hasInstallationAuthority(target))
  }

  /**
   * Trash or delete the account itself. The account is global: trashing or
   * deleting it takes it out of every workspace, so inside a workspace it
   * has the reach of `updateCredentials`. A workspace admin removes a shared
   * member from its own workspace through the members route instead.
   */
  async removeAccount(
    actor: User | null,
    target: User | null,
  ): Promise<boolean> {
    return this.updateCredentials(actor, target)
  }

  /** Sending the account to the trash, alone or in bulk. */
  async trash(actor: User | null, target: User | null): Promise<boolean> {
    return this.unlessPrivileged(actor, target)
  }

  /** Deleting the account for good, alone, in bulk or emptying the trash. */
  async delete(actor: User | null, target: User | null): Promise<boolean> {
    if (!(await this.authority.isMaster(target))) return true
    return this.authority.isMaster(actor)
  }

  private async managesInstallationUsers(actor: User | null): Promise<boolean> {
    if (await this.authority.isMaster(actor)) return true
    const capabilities =
      await this.authority.resolveInstallationCapabilities(actor)
    return capabilities.has(AREA_CAPABILITY.MANAGE_USERS)
  }

  /**
   * Through the current environment closure: everything the target has there, the actor also
   * has. Whoever manages users in the installation answers for the installation, not
   * for the environment.
   */
  private async notAboveActorInWorkspace(
    actor: User | null,
    target: User | null,
  ): Promise<boolean> {
    if (!TenantScope.currentWorkspaceId()) return true
    if (await this.managesInstallationUsers(actor)) return true

    const [held, targetHolds] = await Promise.all([
      this.authority.resolveCapabilities(actor),
      this.authority.resolveCapabilities(target),
    ])
    return Array.from(targetHolds).every((capability) => held.has(capability))
  }

  private async unlessPrivileged(
    actor: User | null,
    target: User | null,
  ): Promise<boolean> {
    if (!(await this.authority.isPrivileged(target))) return true
    return this.authority.isMaster(actor)
  }
}
