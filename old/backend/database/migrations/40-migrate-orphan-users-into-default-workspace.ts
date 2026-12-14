/**
 * Migration: links to the default workspace every account left without any
 * membership.
 *
 * 36 linked everyone who existed at the switch. After it, however,
 * `POST /users` created the account and did not create the link. The account was born
 * with a workspace group in `user.group` and no membership. That did not hurt while the
 * account listing ignored workspaces; now that it filters by membership, the
 * orphan account would simply vanish from the screen where it was created.
 *
 * The criterion is **zero membership in any workspace**, not "no membership
 * in the default one": whoever was already invited to some workspace has an owner,
 * and dragging them into the default one would grant access nobody granted.
 *
 * `groups` comes from the `user` itself (`{group} ∪ groups`), as 36 did. The ids
 * are already the workspace's, because 38 remapped the groups before these accounts
 * existed.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_ORPHAN_USERS_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/40-migrate-orphan-users-into-default-workspace.ts
 *   Prod: node database/migrations/40-migrate-orphan-users-into-default-workspace.js
 */

import { DefaultWorkspace } from './_shared.default-workspace'
import { WorkspaceMember } from './_shared.workspace-member'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: contas sem vínculo'

type UserDocument = {
  _id: unknown
  group?: unknown
  groups?: unknown[]
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_ORPHAN_USERS_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a vincular'
    }

    const members = db.collection('workspace-members')
    const users = db.collection<UserDocument>('users')

    const linkedIds = await members.distinct('user', {})
    const linked = new Set(linkedIds.map((id) => String(id)))

    const now = new Date()
    let created = 0

    for await (const user of users.find({})) {
      if (linked.has(String(user._id))) continue

      const isNew = await WorkspaceMember.upsertMembership(members, {
        workspace: workspaceId,
        user: user._id,
        groups: WorkspaceMember.userGroupIds(user, { dropFalsy: true }),
        now,
      })

      if (isNew) created += 1
    }

    logger.item(`${created} conta(s) vinculada(s) ao ambiente padrão`)

    return `${created} conta(s) sem vínculo adotada(s) pelo ambiente padrão`
  },
})
