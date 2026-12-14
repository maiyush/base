import type { Table } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import type { Translate } from '#core/i18n'
import type HTTPException from '#exceptions/http.exception'

import type { RowAccessSettings } from './settings-schema'

/**
 * The **writing** side of the row-access plugin: ensures the table has the
 * fields the guard depends on (the time window date, the visibility
 * dropdown), reorders the new fields and backfills the existing rows.
 *
 * It was inside the guard itself — a read object, consulted on every
 * listing and every `canRead`, that provisioned schema. They are different
 * life cycles: this runs **once**, when the plugin is bound to the table.
 */
export abstract class RowAccessProvisionerContract {
  abstract provision(
    t: Translate,
    table: Table,
    settings: RowAccessSettings,
  ): Promise<Either<HTTPException, { wasCreated: boolean }>>
}
