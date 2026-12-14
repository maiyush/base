/**
 * Grants `USE_PASSWORD_VAULT` to the **workspace** groups of whoever uses the vault.
 *
 * 55 granted the capability to the `user.group`/`user.groups[]` groups of the
 * channel owners and members. Those are the groups of the **installation plane**.
 * The vault channels are scoped by workspace, and inside a workspace the
 * capability closure comes from the **membership** groups
 * (`workspace-members.groups`, see `user-group-authority.service.ts`), not from
 * `user.group`. The grant landed in the wrong plane: whoever already used the vault in a
 * workspace stayed without the capability in there, and lost access.
 *
 * Here, for each channel of a workspace, the owners and members are crossed with the
 * membership of **that** workspace, and the capability goes to its groups. The
 * population is the same one 55 meant to serve -- whoever already had a channel --, only
 * in the plane where the check happens. An installation channel (no workspace) was already
 * served by 55.
 *
 * Does not edit 55: an applied migration does not change, it is fixed with another one.
 *
 * Idempotent: `$addToSet`, and the marker ensures a single pass.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/65-migrate-password-vault-workspace-groups.ts
 */
import { ObjectId } from 'mongodb'

import { Capability } from './_shared.capability'
import { MigrationRunner } from '../runners/migration-runner'

const CAPABILITY_SLUG = 'USE_PASSWORD_VAULT'

type ChannelDocument = {
  workspace?: ObjectId | null
  owner?: unknown
  members?: unknown
}

await MigrationRunner.runMigration({
  title: 'Cofre de senhas: capacidade nos grupos do ambiente',
  marker: 'MIGRATION_PASSWORD_VAULT_WORKSPACE_GROUPS_AT',
  async run({ db, logger }): Promise<string> {
    const capability = await db
      .collection('permissions')
      .findOne({ slug: CAPABILITY_SLUG })
    if (!capability) return `permissão ${CAPABILITY_SLUG} não existe`

    // No scope plugin: the raw driver sees the channels of every workspace.
    const channels = await db
      .collection<ChannelDocument>('password_channels')
      .find(
        { workspace: { $ne: null } },
        { projection: { workspace: 1, owner: 1, members: 1 } },
      )
      .toArray()

    // Workspace -> who has a channel in it.
    const holdersByWorkspace = new Map<string, Set<string>>()
    for (const channel of channels) {
      if (!channel.workspace) continue
      const key = String(channel.workspace)
      const holders = holdersByWorkspace.get(key) ?? new Set<string>()
      for (const holder of Capability.channelHolders(channel))
        holders.add(holder)
      holdersByWorkspace.set(key, holders)
    }

    const groupIds = new Set<string>()
    for (const [workspace, holders] of holdersByWorkspace) {
      const memberships = await db
        .collection<{ groups?: unknown }>('workspace-members')
        .find(
          {
            workspace: ObjectId.createFromHexString(workspace),
            user: { $in: Capability.toObjectIds(holders) },
          },
          { projection: { groups: 1 } },
        )
        .toArray()
      for (const membership of memberships) {
        if (!Array.isArray(membership.groups)) continue
        for (const group of membership.groups) groupIds.add(String(group))
      }
    }

    if (groupIds.size === 0) return 'nenhum grupo de ambiente a conceder'

    const now = new Date()
    const modified = await Capability.grantCapability(
      db.collection('user-groups'),
      { _id: { $in: Capability.toObjectIds(groupIds) } },
      capability._id,
      now,
    )

    logger.item(
      `${holdersByWorkspace.size} ambiente(s) com canal, ${groupIds.size} grupo(s) alcançado(s)`,
    )
    return `${modified} grupo(s) de ambiente receberam ${CAPABILITY_SLUG}`
  },
})
