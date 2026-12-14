import type { Translate } from '#core/i18n'

import type {
  SourceDescriptor,
  SourceTable,
  SourceTableSummary,
} from './ir.types'

/**
 * Reads the source metadata and returns the IR.
 *
 * It is the last layer that knows old versions exist. From plan/diff/dry-run/
 * apply onwards, only the IR exists.
 *
 * There is no adapter class per version: of the four legacy shapes this
 * plugin serves, three change nothing in the read (permissions are ignored,
 * the workspace scope does not apply to queries with the native driver, and legacy
 * and new relations are both out of scope in this version). The only one that really
 * changes is where the dynamic collection lives, and that is a commented `if`; four
 * empty classes would be ceremony, not architecture.
 */
export abstract class IntrospectionContract {
  /** Table headers, with field and record counts. */
  abstract listTables(
    t: Translate,
    source: SourceDescriptor,
  ): Promise<SourceTableSummary[]>

  /** Full IR of a table, with a sample of real values. */
  abstract describeTable(
    t: Translate,
    source: SourceDescriptor,
    tableId: string,
    sampleSize: number,
  ): Promise<SourceTable | null>
}
