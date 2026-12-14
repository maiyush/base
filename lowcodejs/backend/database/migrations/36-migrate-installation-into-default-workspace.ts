/**
 * Migration: converts the existing installation into the **default workspace**.
 *
 * The previous premise was the opposite: the installation did not become a
 * workspace, and workspaces were born next to it. It was revised: an installation
 * **is** a workspace, the first one, and the next ones are born next to it. Without
 * that the installation stayed a data plane with no name, no members and no place
 * in the switcher, and the same table had to be explained twice ("in the installation"
 * versus "in a workspace").
 *
 * Designed for **zero data movement**: the default workspace gets the
 * `DB_DATA_DATABASE` itself as `dataDatabase` and an empty storage prefix. The
 * dynamic collections and the files already written stay exactly where they
 * are; only new workspaces get their own database and prefix.
 *
 * Name and slug come from the Setting's `SYSTEM_NAME`: the default workspace inherits
 * the installation's identity, instead of becoming a generic "default".
 *
 * A **new** installation does not go through here: migrations run before the seeders
 * and there is no user at all (the MASTER is born in the Setup Wizard). In that case
 * the default workspace is created by the wizard itself, in the step where the
 * operator gives the name.
 *
 * Writes the workspace id to the instance Setting (`MIGRATION_DEFAULT_WORKSPACE_ID`).
 * Migrations 37 to 39 read **that id**, not a fixed slug: looking up a slug on
 * every boot was the defect of the previous batch: a workspace created through the
 * interface with the looked-up slug would be swallowed by the whole installation.
 *
 * There are no 30 to 34: the 30-33 batch did this conversion by looking up a slug and
 * moving groups, and 34 existed only to undo it; all five were removed. The
 * `docker-entry-point.sh` loop is a sorted glob and does not require contiguous numbering.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_INSTALLATION_INTO_DEFAULT_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/36-migrate-installation-into-default-workspace.ts
 *   Prod: node database/migrations/36-migrate-installation-into-default-workspace.js
 */

import type { ObjectId } from 'mongodb'

import { Env } from '#start/env'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'
import { WorkspaceMember } from './_shared.workspace-member'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Instalação: converte no ambiente padrão'

/**
 * Marker of the removed batch (30 to 33), which converted the installation into the
 * workspace with slug `default`. Where it is written and `default` still exists, the
 * conversion already happened: we adopt that workspace instead of creating a second one.
 */
const LEGACY_MARKER = 'MIGRATION_WORKSPACES_AT'
const LEGACY_SLUG = 'default'

const SLUG_MAX_LENGTH = 80
const FALLBACK_SLUG = 'default'
const FALLBACK_NAME = 'Padrão'

type UserDocument = {
  _id: ObjectId
  group?: ObjectId | null
  groups?: ObjectId[] | null
}

class MigrateInstallationIntoDefaultWorkspace {
  /**
   * Slug from the installation name. Must match the domain's `SLUG_REGEX`
   * (`/^[a-z0-9]+(?:-[a-z0-9]+)*$/`), because it becomes a URL segment and a
   * database name.
   */
  static slugify(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, SLUG_MAX_LENGTH)
      .replace(/-+$/g, '')
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_INSTALLATION_INTO_DEFAULT_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const settings = db.collection('settings')
    const workspaces = db.collection('workspaces')
    const users = db.collection<UserDocument>('users')
    const members = db.collection('workspace-members')

    const instance = await settings.findOne({ workspace: null })

    // Already converted by this migration (or a re-run with `--force`): the written
    // id rules, and we only reassert the `isDefault` flag.
    const recorded = instance?.[DEFAULT_WORKSPACE_ID_FIELD]
    if (recorded) {
      const existing = await workspaces.findOne({ _id: recorded })
      if (existing) {
        await workspaces.updateOne(
          { _id: existing._id },
          { $set: { isDefault: true } },
        )
        return `ambiente padrão já registrado: ${String(existing.slug)}`
      }
    }

    // An installation where the 30 to 33 batch already ran: the `default` workspace is the
    // converted installation itself. Adopting is right; creating another would duplicate the
    // plane and leave the data split between the two. The slug is **not** renamed:
    // it has already become a database name and a file prefix.
    if (instance?.[LEGACY_MARKER]) {
      const legacy = await workspaces.findOne({ slug: LEGACY_SLUG })

      if (legacy) {
        await workspaces.updateOne(
          { _id: legacy._id },
          { $set: { isDefault: true } },
        )
        await settings.updateOne(
          { _id: instance._id },
          { $set: { [DEFAULT_WORKSPACE_ID_FIELD]: legacy._id } },
        )

        logger.item(`ambiente legado adotado: ${String(legacy.slug)}`)

        return 'conversão anterior adotada como ambiente padrão'
      }
    }

    const total = await users.countDocuments({})

    if (total === 0) {
      return 'instalação nova: o ambiente padrão nasce no Setup Wizard'
    }

    // Owner: the first MASTER **of the installation**. Without one the installation did not go
    // through the wizard, and the first user serves; `owner` is required in the schema.
    const masterGroup = await db
      .collection('user-groups')
      .findOne({ slug: 'MASTER', workspace: null })

    let owner = await users.findOne({}, { sort: { createdAt: 1 } })
    if (masterGroup) {
      const master = await users.findOne(
        { group: masterGroup._id },
        { sort: { createdAt: 1 } },
      )
      if (master) owner = master
    }

    if (!owner) return 'nenhum usuário encontrado: nada a converter'

    let name = FALLBACK_NAME
    if (
      typeof instance?.SYSTEM_NAME === 'string' &&
      instance.SYSTEM_NAME.trim()
    )
      name = instance.SYSTEM_NAME.trim()

    let slug = MigrateInstallationIntoDefaultWorkspace.slugify(name)
    if (slug.length < 2) slug = FALLBACK_SLUG

    // A collision only happens if someone already created a workspace with that identifier
    // through the interface. Numeric suffix instead of failing: aborting here would bring
    // the boot down (`set -e`) and the installation would stay unconverted.
    const base = slug
    let attempt = 1
    while (await workspaces.findOne({ slug })) {
      attempt += 1
      slug = `${base.slice(0, SLUG_MAX_LENGTH - 4)}-${attempt}`
    }

    const now = new Date()

    const created = await workspaces.insertOne({
      name,
      slug,
      description: null,
      logo: null,
      // The installation's own database and prefix: this is what makes the
      // conversion free: no dynamic collection and no file
      // moves. New workspaces derive both from their own slug.
      dataDatabase: Env.DB_DATA_DATABASE,
      storagePrefix: '',
      isDefault: true,
      owner: owner._id,
      trashed: false,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    })

    logger.item(`ambiente padrão "${name}" (${slug})`)

    let linked = 0

    // Everyone who already had an account becomes a member: the whole installation was the
    // workspace, and nobody may lose access to their own data at the switch. The group
    // ids here are still the installation's; migration 38 remaps them to
    // the workspace's copies.
    for await (const user of users.find({})) {
      const isNew = await WorkspaceMember.upsertMembership(members, {
        workspace: created.insertedId,
        user: user._id,
        groups: WorkspaceMember.userGroupIds(user),
        now,
      })

      if (isNew) linked += 1
    }

    logger.item(`${linked} membro(s) vinculado(s) de ${total} usuário(s)`)

    await settings.updateOne(
      { workspace: null },
      { $set: { [DEFAULT_WORKSPACE_ID_FIELD]: created.insertedId } },
      { upsert: true },
    )

    return `ambiente padrão "${slug}" + ${linked} membro(s)`
  },
})
