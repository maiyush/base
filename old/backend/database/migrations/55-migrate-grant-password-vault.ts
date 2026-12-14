/**
 * Migration: grants `USE_PASSWORD_VAULT` to whoever already used the password vault.
 *
 * The `/e/apps/senhas` routes had only `AuthenticationMiddleware`: a just
 * registered account listed channels, took an id and read the secrets. They now
 * require their own capability.
 *
 * Who "already used it" is not "everyone authenticated", which was who could get in --
 * granting the capability to everyone would reproduce the defect under another name. It is
 * the owners and members of the existing channels: the people the vault serves.
 *
 * The capability belongs to a **group**, and a person carries the main group
 * (`user.group`) and the additional ones (`user.groups[]`); the migration grants it to
 * those people's groups. On a small installation, where everyone is in the same
 * group, that amounts to granting it to everyone -- which is exactly the population that
 * already had access, so there is no regression, and the operator can narrow it later
 * in Groups.
 *
 * An installation **without any channel** grants it to nobody: there is no use to preserve,
 * and the vault is born closed. The MASTER still gets in through `isMaster`.
 *
 * It does not depend on the seeder: the `Permission` is created here by upsert -- the
 * migrations run **before** the seeders on boot, and without the document there would be
 * no id to put in the group. The seeder does the same upsert afterwards, idempotently.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_GRANT_PASSWORD_VAULT_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/55-migrate-grant-password-vault.ts
 *   Prod: node database/migrations/55-migrate-grant-password-vault.js
 */

import { Capability } from './_shared.capability'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Capacidade do cofre de senhas'

const CAPABILITY = { slug: 'USE_PASSWORD_VAULT' }

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_GRANT_PASSWORD_VAULT_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const permissions = db.collection('permissions')
    const users = db.collection('users')
    const groups = db.collection('user-groups')
    const channels = db.collection('password_channels')
    const now = new Date()

    const capability = await Capability.ensureCapability(
      permissions,
      CAPABILITY.slug,
      now,
    )
    if (!capability) {
      return { summary: 'permissão não pôde ser criada', keepPending: true }
    }

    // No scope plugin here: the raw driver sees the channels of every
    // workspace, which is what this sweep needs.
    const documents = await channels
      .find({}, { projection: { owner: 1, members: 1 } })
      .toArray()

    const userIds = new Set<string>()
    for (const channel of documents) {
      for (const holder of Capability.channelHolders(channel))
        userIds.add(holder)
    }

    if (userIds.size === 0) {
      logger.item('nenhum canal de senhas; a capacidade nasce sem ninguém')
      return 'nenhum canal existente, capacidade criada sem concessão'
    }

    const holders = await users
      .find(
        { _id: { $in: Capability.toObjectIds(userIds) } },
        { projection: { group: 1, groups: 1 } },
      )
      .toArray()

    const groupIds = new Set<string>()
    for (const holder of holders) {
      if (holder.group) groupIds.add(String(holder.group))
      if (Array.isArray(holder.groups)) {
        for (const group of holder.groups) groupIds.add(String(group))
      }
    }

    if (groupIds.size === 0) {
      logger.item('os donos e membros dos canais não têm grupo resolvível')
      return 'capacidade criada, nenhum grupo a conceder'
    }

    const modified = await Capability.grantCapability(
      groups,
      { _id: { $in: Capability.toObjectIds(groupIds) } },
      capability._id,
      now,
    )

    logger.item(
      `${userIds.size} pessoa(s) com canal, ${groupIds.size} grupo(s) alcançado(s)`,
    )

    return `${modified} grupo(s) receberam ${CAPABILITY.slug}`
  },
})
