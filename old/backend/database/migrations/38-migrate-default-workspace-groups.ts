/**
 * Migration: gives the default workspace the groups that belonged to the installation.
 *
 * `UserGroup` is scoped, so an installation group does not exist for whoever is
 * inside the workspace: the capability closure comes back empty and the member has
 * no permission at all. The previous batch solved this by **moving** the groups, and
 * that was its wrong part: the instance closure (`instanceClosure`, which recognizes
 * the super admin) resolves `user.group` in the `workspace: null` plane. With the
 * groups moved, every account lost installation authority at once: nobody would
 * create a workspace anymore, and the Setup itself would become unreachable.
 *
 * Here the groups are **copied**. The installation keeps its own (instance
 * authority intact) and the workspace gets its own documents, with the same slug,
 * name, description and permissions. After that the references that came along with
 * the documents stamped by 37 are remapped to the copies:
 *
 *   - `tables.permissions.<acao>.group`
 *   - `fields.permissions.{list,form,detail}.group`
 *   - `menus.visibility.group`
 *   - `user-groups.encompasses[]` (inside the copies themselves)
 *   - `workspace-members.groups[]` (36 wrote the installation ids)
 *
 * The group seeder runs afterwards and runs `ensureSystemGroups` in each workspace,
 * matching by slug: the copies of the 4 system groups are recognized and only
 * updated, without duplicating.
 *
 * Idempotent by construction: the map goes from installation id to copy id,
 * so a second pass finds nothing else to remap.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_DEFAULT_WORKSPACE_GROUPS_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/38-migrate-default-workspace-groups.ts
 *   Prod: node database/migrations/38-migrate-default-workspace-groups.js
 */

import type { Merge } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'

import { DefaultWorkspace } from './_shared.default-workspace'
import { WorkspaceMember } from './_shared.workspace-member'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Ambiente padrão: grupos e bindings'

type BindingDocument = {
  kind?: string
  group?: ObjectId | null
}

/** The document's plane. `null` (or missing) is the installation. */
type Scoped = {
  workspace?: ObjectId | null
}

type GroupDocument = Merge<
  Scoped,
  {
    _id: ObjectId
    name: string
    slug: string
    description?: string | null
    permissions?: ObjectId[] | null
    encompasses?: ObjectId[] | null
    trashed?: boolean
    trashedAt?: Date | null
    createdAt?: Date
    updatedAt?: Date
  }
>

type BindingMapDocument = Merge<
  Scoped,
  {
    _id: ObjectId
    permissions?: Record<string, BindingDocument | null> | null
  }
>

type MenuDocument = Merge<
  Scoped,
  {
    _id: ObjectId
    visibility?: BindingDocument | null
  }
>

type MemberDocument = Merge<
  Scoped,
  {
    _id: ObjectId
    groups?: ObjectId[] | null
  }
>

class MigrateDefaultWorkspaceGroups {
  /** Translates a list of installation ids into the ids of the workspace copies. */
  static remapIds(ids: ObjectId[], idMap: Map<string, ObjectId>): ObjectId[] {
    return ids.map((id) => idMap.get(String(id)) ?? id)
  }

  /**
   * Remaps the `group` of a bindings map (`{ action: { kind, group } }`).
   * Returns `true` when some entry changed, so the caller only writes what it
   * needs.
   */
  static remapBindingMap(
    permissions: Record<string, BindingDocument | null>,
    idMap: Map<string, ObjectId>,
  ): boolean {
    let changed = false

    for (const binding of Object.values(permissions)) {
      if (!binding?.group) continue

      const next = idMap.get(String(binding.group))
      if (!next) continue

      binding.group = next
      changed = true
    }

    return changed
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_DEFAULT_WORKSPACE_GROUPS_AT',
  async run({ db, logger }): Promise<string> {
    const { workspaceId } = await DefaultWorkspace.readDefaultWorkspace(db)

    if (!workspaceId) {
      return 'sem ambiente padrão: instalação nova, nada a copiar'
    }

    const groups = db.collection<GroupDocument>('user-groups')

    // `{ workspace: null }` also covers the document without the field, which is how the
    // groups were born before the scope existed.
    const installationGroups = await groups.find({ workspace: null }).toArray()

    if (installationGroups.length === 0) {
      return 'instalação sem grupos: nada a copiar'
    }

    const now = new Date()
    const idMap = new Map<string, ObjectId>()
    let copied = 0

    for (const group of installationGroups) {
      // A copy with that slug already exists (second run, or the seeder got there
      // first): reuses it instead of creating a second one.
      const existing = await groups.findOne({
        workspace: workspaceId,
        slug: group.slug,
      })

      if (existing) {
        idMap.set(String(group._id), existing._id)
        continue
      }

      const created = await groups.insertOne({
        _id: new ObjectId(),
        workspace: workspaceId,
        name: group.name,
        slug: group.slug,
        description: group.description ?? null,
        // Permissions are installation documents and are **not** scoped:
        // referencing the same ids is correct.
        permissions: group.permissions ?? [],
        // Installation ids for now; remapped right below, when the map
        // is complete.
        encompasses: group.encompasses ?? [],
        trashed: group.trashed ?? false,
        trashedAt: group.trashedAt ?? null,
        createdAt: now,
        updatedAt: now,
      })

      idMap.set(String(group._id), created.insertedId)
      copied += 1
    }

    logger.item(`${copied} grupo(s) copiado(s) para o ambiente`)

    // Hierarchy: the copies' `encompasses` still point to the installation.
    for (const [, copyId] of idMap) {
      const copy = await groups.findOne({ _id: copyId })
      if (!copy?.encompasses?.length) continue

      const next = MigrateDefaultWorkspaceGroups.remapIds(
        copy.encompasses,
        idMap,
      )
      await groups.updateOne({ _id: copyId }, { $set: { encompasses: next } })
    }

    let bindings = 0

    for (const name of ['tables', 'fields']) {
      const collection = db.collection<BindingMapDocument>(name)
      const documents = await collection
        .find({ workspace: workspaceId, permissions: { $ne: null } })
        .toArray()

      for (const document of documents) {
        if (!document.permissions) continue
        if (
          !MigrateDefaultWorkspaceGroups.remapBindingMap(
            document.permissions,
            idMap,
          )
        )
          continue

        await collection.updateOne(
          { _id: document._id },
          { $set: { permissions: document.permissions } },
        )
        bindings += 1
      }
    }

    const menus = db.collection<MenuDocument>('menus')
    const menuDocuments = await menus
      .find({ workspace: workspaceId, 'visibility.group': { $ne: null } })
      .toArray()

    for (const menu of menuDocuments) {
      const current = menu.visibility?.group
      if (!current) continue

      const next = idMap.get(String(current))
      if (!next) continue

      await menus.updateOne(
        { _id: menu._id },
        { $set: { 'visibility.group': next } },
      )
      bindings += 1
    }

    logger.item(`${bindings} binding(s) remapeado(s)`)

    const members = db.collection<MemberDocument>('workspace-members')
    const memberDocuments = await members
      .find({ workspace: workspaceId })
      .toArray()

    let remapped = 0

    for (const member of memberDocuments) {
      if (!member.groups?.length) continue

      const next = MigrateDefaultWorkspaceGroups.remapIds(member.groups, idMap)
      if (WorkspaceMember.sameIds(next, member.groups)) continue

      await members.updateOne({ _id: member._id }, { $set: { groups: next } })
      remapped += 1
    }

    logger.item(
      `${remapped} membership(s) apontando para os grupos do ambiente`,
    )

    return `${copied} grupo(s), ${bindings} binding(s), ${remapped} membership(s)`
  },
})
