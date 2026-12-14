import { PasswordVaultBase } from '#extensions/apps/modules/passwords/_shared.password-vault.base'
import type {
  PasswordChannel,
  PasswordUserRef,
} from '#extensions/apps/modules/passwords/passwords.types'
import type { PasswordChannelRecord } from '#extensions/apps/modules/passwords/repositories/password-channel/password-channel.repository'
import type { UserRepository } from '#repositories/user/user.repository'
import type WorkspaceService from '#services/workspace/workspace.service'

/**
 * What the channel actions share: the accepted members and the channel as
 * the response shows it (`backend.md` §3, template method base).
 */
export abstract class PasswordChannelBase extends PasswordVaultBase {
  constructor(
    users: UserRepository,
    protected readonly workspace: WorkspaceService,
  ) {
    super(users)
  }

  /**
   * The ids of `members` that are a live account and, in a workspace, a
   * member of it. The body was stored as it came: a made-up id or an account
   * of another workspace became a member of the channel (and whoever got it
   * later inherited access to the vault). What does not pass is dropped, like
   * the duplicate.
   */
  protected async knownMembers(
    ids: ReadonlyArray<string>,
  ): Promise<Array<string>> {
    const known = await this.resolveUsers(ids)
    // `null` outside a workspace (installation): there only a live account counts.
    const planeMembers = await this.workspace.currentPlaneMemberIds()
    const inPlane = planeMembers && new Set(planeMembers)
    const accepted: Array<string> = []

    for (const id of new Set(ids)) {
      if (!known.has(id)) continue
      if (inPlane && !inPlane.has(id)) continue
      accepted.push(id)
    }

    return accepted
  }

  protected serialize(
    channel: PasswordChannelRecord,
    users: Map<string, PasswordUserRef>,
    entriesCount: number,
    viewerId?: string,
  ): PasswordChannel {
    // A public channel shows to whoever is not a member, and the e-mail of
    // owner and members is not theirs to see: only the name goes.
    const outsider =
      viewerId !== undefined &&
      viewerId !== channel.owner &&
      !channel.members.includes(viewerId)
    const ref = (id: string): PasswordUserRef | string => {
      const user = users.get(id)
      if (!user) return id
      if (!outsider) return user
      return { _id: user._id, name: user.name, email: '' }
    }
    return {
      _id: channel._id,
      name: channel.name,
      description: channel.description,
      private: channel.private,
      owner: ref(channel.owner),
      members: channel.members.map(ref),
      entriesCount,
      createdAt: channel.createdAt.toISOString(),
      updatedAt: channel.updatedAt.toISOString(),
    }
  }
}
