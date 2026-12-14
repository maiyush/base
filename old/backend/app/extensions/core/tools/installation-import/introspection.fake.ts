import type { Translate } from '#core/i18n'

import { IntrospectionContract } from './introspection.contract'
import type {
  SourceDescriptor,
  SourceTable,
  SourceTableSummary,
} from './ir.types'

/**
 * The source installation in memory, for unit specs (`domain.md` §10): no
 * legacy Mongo. A spec puts each table in `tables`, under the slug `describe`
 * is asked for; an unknown slug answers `null`, like a table the source
 * dropped. `unreachable` makes every read fail like a source that is down.
 */
export class IntrospectionFake extends IntrospectionContract {
  readonly tables = new Map<string, SourceTable>()
  unreachable = false

  listTables(
    _t: Translate,
    _source: SourceDescriptor,
  ): Promise<SourceTableSummary[]> {
    if (this.unreachable) return this.down()
    return Promise.resolve(
      [...this.tables.values()].map(
        ({ fields: _fields, samples: _samples, ...summary }) => summary,
      ),
    )
  }

  describeTable(
    _t: Translate,
    _source: SourceDescriptor,
    tableId: string,
    _sampleSize: number,
  ): Promise<SourceTable | null> {
    if (this.unreachable) return this.down()
    return Promise.resolve(structuredClone(this.tables.get(tableId) ?? null))
  }

  private down(): Promise<never> {
    return Promise.reject(new Error('source unreachable'))
  }
}
