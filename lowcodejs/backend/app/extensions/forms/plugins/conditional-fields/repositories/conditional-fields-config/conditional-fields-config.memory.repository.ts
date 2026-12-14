import type { ConditionalFieldsConfig } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'

import { ConditionalFieldsConfigRepository } from './conditional-fields-config.repository'

/**
 * `ConditionalFieldsConfigRepository` over a `Map` keyed by table id, for the
 * use-case unit specs (`domain.md` §5.3). Reads and writes go through
 * `structuredClone`, so a spec never changes the "database" by reference.
 * There is no workspace plane here: the scope filter is the Mongo one's.
 */
export class ConditionalFieldsConfigMemoryRepository extends ConditionalFieldsConfigRepository {
  private readonly rows = new Map<string, ConditionalFieldsConfig>()

  async findByTable(
    tableId: string,
    tableSlug: string,
  ): Promise<ConditionalFieldsConfig> {
    const row = this.rows.get(tableId)
    if (!row) return { tableId, tableSlug, rules: [] }
    return structuredClone(row)
  }

  async save(
    config: ConditionalFieldsConfig,
  ): Promise<ConditionalFieldsConfig> {
    const row = {
      ...this.rows.get(config.tableId),
      tableId: config.tableId,
      tableSlug: config.tableSlug,
      rules: structuredClone(config.rules),
    }
    this.rows.set(config.tableId, row)
    return structuredClone(row)
  }

  async forgetField(params: {
    tableSlug: string
    fieldId: string
  }): Promise<number> {
    let changed = 0
    for (const row of this.rows.values()) {
      if (row.tableSlug !== params.tableSlug) continue
      const rules = this.withoutField(row.rules, params.fieldId)
      if (JSON.stringify(rules) === JSON.stringify(row.rules)) continue
      row.rules = rules
      changed += 1
    }
    return changed
  }

  async deleteForTable(tableSlug: string): Promise<number> {
    let deleted = 0
    for (const [tableId, row] of this.rows) {
      if (row.tableSlug !== tableSlug) continue
      this.rows.delete(tableId)
      deleted += 1
    }
    return deleted
  }
}
