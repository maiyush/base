/**
 * Migration: returns `user.group`/`user.groups[]` to the installation plane, and
 * `workspace-members.groups[]` to the plane of the workspace itself.
 *
 * The invariant: the account belongs to the **installation**, and `user.group`/`user.groups[]`
 * are the only source of instance authority -- `UserGroupService.isMaster` and
 * `isPrivileged` resolve the closure inside `runInInstallationScope`. A scoped
 * group id there simply does not show up in the map and the closure comes back empty,
 * **with no error and no log**, denying every guard that depends on it: admin
 * routes, the Setup Wizard, the workspaces CRUD, the socket handshake,
 * and even the protection that prevents shredding the MASTER account. Authority *inside*
 * a workspace is something else and lives in `WorkspaceMember.groups[]`, which references
 * that workspace's groups.
 *
 * How the data broke: the removed batch (30 to 33, commit `4c629614`) stamped the
 * installation groups with the workspace
 * (`user-groups.updateMany({ workspace: { $exists: false } }, ...)`) and kept
 * `user.group` pointing to them. On an installation that went through it, the
 * seeder recreated new installation groups and nobody started pointing to
 * them; the MASTER account was left with the stamped group and lost everything. The
 * current batch (36 to 42) **copies** instead of moving, but none of its migrations
 * writes to the `users` collection, so the earlier damage was never undone.
 *
 * Migration 40, the other way around, wrote the account's `{group} ∪ groups` into
 * `member.groups[]` without remapping: for an account of the installation plane that
 * puts an installation id inside the membership, where the workspace closure does
 * not find it either. Both sides are fixed here.
 *
 * **No authority is lost along the way.** Before repointing the account, the
 * link with the orphan group's workspace is ensured by an upsert with the original
 * ids: without it the repair would give back the installation and take away the workspace.
 *
 * A custom workspace group has no counterpart in the installation and falls into
 * REGISTERED -- same rule as `WorkspaceService.installationGroupIdFor`. It is never
 * empty: `user.group` is read without optional chaining in the account listing.
 *
 * If the installation REGISTERED is missing too, the id stays **as is** and the marker
 * is **held**: discarding would erase the reference with nothing to put in its place, and
 * writing the marker would leave the repair half done with no second chance. Whoever creates
 * the groups is the seeder, which runs after the migrations, so the next boot
 * finishes the job. Same design as the relationship family.
 *
 * Idempotent by construction: on the second pass no referenced group is
 * in the wrong plane, on either side.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_REPAIR_INSTANCE_GROUP_REFS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/45-migrate-repair-instance-group-refs.ts
 *   Prod: node database/migrations/45-migrate-repair-instance-group-refs.js
 */

import { ObjectId } from 'mongodb'

import { WorkspaceMember } from './_shared.workspace-member'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Reparo: grupos da conta de volta à instalação'

/** Destination of whoever has no counterpart in the installation. */
const FALLBACK_SLUG = 'REGISTERED'

type GroupDocument = {
  _id: ObjectId
  slug: string
  workspace?: ObjectId | null
}

type UserDocument = {
  _id: ObjectId
  group?: ObjectId | null
  groups?: ObjectId[] | null
  trashed?: boolean
}

type MemberDocument = {
  _id: ObjectId
  workspace: ObjectId
  user: ObjectId
  groups?: ObjectId[] | null
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_REPAIR_INSTANCE_GROUP_REFS_AT',
  async run({
    db,
    logger,
  }): Promise<{ summary: string; keepPending?: boolean } | string> {
    const groups = db.collection<GroupDocument>('user-groups')
    const users = db.collection<UserDocument>('users')
    const members = db.collection<MemberDocument>('workspace-members')

    // Live workspaces. The link upsert further below derives the workspace from the
    // **orphan group**, and a group of an archived workspace (or of one that was
    // removed for good, leaving a loose group) still exists in the collection: without
    // this list the repair materialized a member in a workspace nobody enters,
    // with `invitedBy: null` and no trail. Restoring the workspace later
    // would bring in people who were never invited.
    const liveWorkspaces = new Set(
      (
        await db
          .collection('workspaces')
          .find({ trashed: false }, { projection: { _id: 1 } })
          .toArray()
      ).map((workspace) => String(workspace._id)),
    )

    // **Default** workspace: it is the converted installation, and only from it can a
    // privileged slug go back to the account. See `toInstallation`.
    const defaultWorkspace = await db
      .collection('workspaces')
      .findOne({ isDefault: true }, { projection: { _id: 1 } })
    const defaultWorkspaceId = defaultWorkspace?._id ?? null

    let promotionsAvoided = 0

    const all = await groups.find({}).toArray()

    // `byId` resolves the plane and slug of any referenced id; the other
    // two are the destinations of each direction of the repair. There are few groups, so
    // an in-memory sweep avoids one query per reference.
    const byId = new Map<string, GroupDocument>()
    const installationBySlug = new Map<string, ObjectId>()
    const workspaceBySlug = new Map<string, Map<string, ObjectId>>()

    for (const group of all) {
      byId.set(String(group._id), group)

      // `workspace: null` also covers the document without the field, which is how the
      // groups were born before the scope existed.
      if (!group.workspace) {
        installationBySlug.set(group.slug, group._id)
        continue
      }

      const key = String(group.workspace)
      let bySlug = workspaceBySlug.get(key)
      if (!bySlug) {
        bySlug = new Map<string, ObjectId>()
        workspaceBySlug.set(key, bySlug)
      }
      bySlug.set(group.slug, group._id)
    }

    if (installationBySlug.size === 0) {
      // Without an installation group there is nowhere to repoint to. The seeder creates them
      // on every boot, right after the migrations, so the next pass finds them.
      return {
        summary: 'instalação sem grupos: o seeder ainda não passou',
        keepPending: true,
      }
    }

    const fallback = installationBySlug.get(FALLBACK_SLUG)

    /**
     * Installation equivalent, by slug.
     *
     * **A privileged slug only goes up from the default workspace.** The case this
     * migration repairs is the conversion of the installation into the default workspace:
     * there the stamped MASTER copy **is** the installation MASTER, and giving the
     * account back to it restores what it always had. In any other workspace the
     * story is different: Alpha's Master never had instance authority, and
     * mapping by slug would promote it to super admin of the whole installation -- the
     * "silent escalation" the `instanceClosure` comment describes.
     * In those cases the account falls into REGISTERED and the real authority stays
     * whole in the membership, which this same loop preserves before repointing.
     */
    const toInstallation = (id: ObjectId): ObjectId | null => {
      const group = byId.get(String(id))
      if (!group) return fallback ?? null

      const privileged =
        group.slug === 'MASTER' || group.slug === 'ADMINISTRATOR'
      const fromDefault =
        Boolean(group.workspace) &&
        String(group.workspace) === String(defaultWorkspaceId)

      if (privileged && !fromDefault) {
        promotionsAvoided += 1
        return fallback ?? null
      }

      return installationBySlug.get(group.slug) ?? fallback ?? null
    }

    const now = new Date()

    // ── Account: back to the installation ────────────────────
    let repairedUsers = 0
    let linkedMemberships = 0
    let pendingUsers = 0

    // A trashed account does not get a new link: its reference repair
    // still applies (the account can be restored), but materializing
    // membership for whoever was removed fills the workspace with phantom members --
    // `currentPlaneMemberIds` does not filter `users.trashed`.
    for await (const user of users.find({})) {
      const direct: ObjectId[] = []
      if (user.group) direct.push(user.group)
      if (Array.isArray(user.groups)) direct.push(...user.groups)

      const orphans = WorkspaceMember.uniqueIds(direct).filter((id) =>
        Boolean(byId.get(String(id))?.workspace),
      )

      if (orphans.length === 0) continue

      // Preserves the authority before touching the account: the orphan group is valid
      // inside its workspace, and that is where it must keep existing.
      const byWorkspace = new Map<string, ObjectId[]>()
      for (const id of orphans) {
        const workspace = byId.get(String(id))?.workspace
        if (!workspace) continue

        const key = String(workspace)
        byWorkspace.set(key, [...(byWorkspace.get(key) ?? []), id])
      }

      for (const [workspaceKey, groupIds] of byWorkspace) {
        if (!liveWorkspaces.has(workspaceKey)) continue
        if (user.trashed) continue

        const workspaceId = new ObjectId(workspaceKey)

        const isNew = await WorkspaceMember.upsertMembership(
          db.collection('workspace-members'),
          {
            workspace: workspaceId,
            user: user._id,
            groups: groupIds,
            now,
          },
        )

        if (isNew) linkedMemberships += 1
      }

      // Without a counterpart in the installation the id stays **as is**, and the account
      // counts as pending. Discarding would erase the reference with nothing to
      // put in its place, and repointing to another slug would invent authority.
      // Only happens when the installation has groups but neither the looked-up slug nor
      // REGISTERED -- a state the seeder fixes on the next boot.
      const nextGroup = (user.group && toInstallation(user.group)) || user.group
      const nextGroups = WorkspaceMember.uniqueIds(
        (user.groups ?? []).map((id) => toInstallation(id) ?? id),
      )

      const stillOrphan = [nextGroup, ...nextGroups].some(
        (id) => id && Boolean(byId.get(String(id))?.workspace),
      )
      if (stillOrphan) pendingUsers += 1

      const patch: Record<string, unknown> = { updatedAt: now }
      if (nextGroup && String(nextGroup) !== String(user.group)) {
        patch.group = nextGroup
      }
      if (!WorkspaceMember.sameIds(nextGroups, user.groups ?? []))
        patch.groups = nextGroups

      // Only `updatedAt` means nothing actually changed.
      if (Object.keys(patch).length === 1) continue

      await users.updateOne({ _id: user._id }, { $set: patch })
      repairedUsers += 1
    }

    logger.item(`${repairedUsers} conta(s) re-apontada(s) para a instalação`)
    if (promotionsAvoided > 0) {
      logger.item(
        `${promotionsAvoided} referência(s) privilegiada(s) de ambiente não-padrão rebaixada(s) a REGISTERED na conta`,
      )
    }
    logger.item(`${linkedMemberships} vínculo(s) de ambiente preservado(s)`)

    // ── Membership: back to its own workspace ────────────────
    let repairedMembers = 0
    let unmapped = 0

    for await (const member of members.find({})) {
      const current = member.groups ?? []
      if (current.length === 0) continue

      const bySlug = workspaceBySlug.get(String(member.workspace))

      const next = current.flatMap((id) => {
        const group = byId.get(String(id))

        // Already belongs to its own workspace, or is an id that does not resolve: leave it as
        // is. Removing it would take away access with nothing to put in its place.
        if (!group || group.workspace) return [id]

        const copy = bySlug?.get(group.slug)
        if (!copy) {
          unmapped += 1
          return [id]
        }

        return [copy]
      })

      if (WorkspaceMember.sameIds(next, current)) continue

      await members.updateOne(
        { _id: member._id },
        { $set: { groups: WorkspaceMember.uniqueIds(next), updatedAt: now } },
      )
      repairedMembers += 1
    }

    logger.item(`${repairedMembers} vínculo(s) remapeado(s) para o ambiente`)
    if (unmapped > 0) {
      logger.item(
        `${unmapped} referência(s) sem cópia no ambiente, mantida(s) como estavam`,
      )
    }

    const summary = `${repairedUsers} conta(s) e ${repairedMembers} vínculo(s) reparado(s)`

    // An account was left pointing to a workspace group: the slug (or
    // REGISTERED) is missing in the installation, and whoever creates them is the seeder, which
    // runs **after** the migrations. Holding the marker makes the next boot finish the job --
    // writing it here would leave the repair half done and with no second chance.
    // Same design as the relationship family.
    if (pendingUsers > 0) {
      logger.item(
        `${pendingUsers} conta(s) sem contrapartida na instalação: reprocessa no próximo boot`,
      )

      return { summary, keepPending: true }
    }

    return summary
  },
})
