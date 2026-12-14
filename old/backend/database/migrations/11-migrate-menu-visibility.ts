/**
 * Migration: backfill of the menu options' visibility.
 *
 * Sets `visibility = { kind: 'PUBLIC', group: null }` on menus that still lack
 * the field (legacy behavior: menu visible to everyone).
 *
 * Idempotent via a marker in the Setting singleton:
 *   - MIGRATION_MENU_VISIBILITY_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/11-migrate-menu-visibility.ts
 *   Prod: node database/migrations/11-migrate-menu-visibility.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Visibilidade dos menus'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_MENU_VISIBILITY_AT',
  async run({ db }): Promise<string> {
    const result = await MigrationRunner.backfillMissing(
      db.collection('menus'),
      { $or: [{ visibility: { $exists: false } }, { visibility: null }] },
      { $set: { visibility: { kind: 'PUBLIC', group: null } } },
    )

    return `${result.updated} de ${result.total} menus atualizados`
  },
})
