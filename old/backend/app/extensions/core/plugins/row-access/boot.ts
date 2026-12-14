import { getInstanceByToken } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { ExtensionBootContext } from '#services/extension/extension.contract'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

import { RowAccessControlGuard } from './guard.service'

/**
 * Row access plugin of the `core` package: one row guard that combines three
 * mechanisms, configured per table in `settings-schema.ts`.
 *
 * 1. Visibility by group: a DROPDOWN field (`visibility` by default, 2 to 8
 *    UPPER_SNAKE_CASE values) and a `groupMatrix` mapping each value to the
 *    group ids that may see the row.
 * 2. Creator bypass: the creator always sees, edits and deletes their own rows.
 * 3. Date window: `off` (default), `createdAt-sliding` (N days),
 *    `createdAt-fixed` (date range) or `field-range` (DATE fields of the table).
 *
 * MASTER and ADMINISTRATOR are never blocked, whatever the matrix says: the
 * privileged bypass in `RowAccessGuardService` prevents a lockout.
 *
 * When bound to a table, the provisioner creates the visibility field and the
 * `field-range` DATE fields if missing, updates the table schema and backfills
 * rows without visibility with `defaultValue`.
 *
 * The plugin registers itself in the core, not the other way around: the core
 * used to import the concrete guard and self-register it in its constructor,
 * which made the core depend on the extension.
 */
export default function boot({ pluginKey }: ExtensionBootContext): void {
  const guard = getInstanceByToken<RowAccessControlGuard>(RowAccessControlGuard)

  if (guard.pluginKey !== pluginKey) {
    // The key is the plugin identity in each table's `tableSettings`:
    // diverging from the path on disk would silently break the already stored link.
    logger.warn(
      `[row-access] pluginKey "${guard.pluginKey}" diverge do disco ("${pluginKey}")`,
    )
  }

  getInstanceByToken<RowAccessGuardService>(RowAccessGuardService).register(
    guard,
  )
}
