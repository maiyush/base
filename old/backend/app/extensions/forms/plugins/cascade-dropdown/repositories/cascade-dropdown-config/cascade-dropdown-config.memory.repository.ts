import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'

import type { CascadeDropdownFieldRef } from './cascade-dropdown-config.repository'
import { CascadeDropdownConfigRepository } from './cascade-dropdown-config.repository'

/**
 * `CascadeDropdownConfigRepository` over a `Map` keyed by target field, for
 * the use-case unit specs (`domain.md` §5.3). Reads and writes go through
 * `structuredClone`, so a spec never changes the "database" by reference.
 * There is no workspace plane here: the scope filter is the Mongo one's.
 */
export class CascadeDropdownConfigMemoryRepository extends CascadeDropdownConfigRepository {
  private readonly rows = new Map<string, CascadeDropdownConfig>()

  async findByTarget(
    _targetTableSlug: string,
    targetFieldId: string,
  ): Promise<CascadeDropdownConfig | null> {
    const row = this.rows.get(targetFieldId)
    if (!row) return null
    return structuredClone(row)
  }

  async save(data: CascadeDropdownConfig): Promise<CascadeDropdownConfig> {
    const row = {
      ...this.rows.get(data.targetFieldId),
      ...structuredClone(data),
    }
    this.rows.set(data.targetFieldId, row)
    return structuredClone(row)
  }

  async deleteForField(ref: CascadeDropdownFieldRef): Promise<number> {
    return this.deleteWhere((row) => this.pointsTo(row, ref))
  }

  async deleteForTable(tableSlug: string): Promise<number> {
    return this.deleteWhere(
      (row) =>
        row.targetTableSlug === tableSlug || row.sourceTableSlug === tableSlug,
    )
  }

  /** The `$or` of the Mongo `deleteForField`: by id, and by slug when given. */
  private pointsTo(
    row: CascadeDropdownConfig,
    ref: CascadeDropdownFieldRef,
  ): boolean {
    const slug = ref.fieldSlug
    const onTarget =
      row.targetTableSlug === ref.tableSlug &&
      (row.targetFieldId === ref.fieldId ||
        row.parentFieldId === ref.fieldId ||
        (Boolean(slug) &&
          (row.targetFieldSlug === slug || row.parentFieldSlug === slug)))
    const onSource =
      row.sourceTableSlug === ref.tableSlug &&
      (row.childFieldId === ref.fieldId ||
        (Boolean(slug) && row.childFieldSlug === slug) ||
        row.filters.some(
          (filter) =>
            filter.fieldId === ref.fieldId ||
            (Boolean(slug) && filter.fieldSlug === slug),
        ))
    return onTarget || onSource
  }

  private deleteWhere(
    matches: (row: CascadeDropdownConfig) => boolean,
  ): number {
    let deleted = 0
    for (const [key, row] of this.rows) {
      if (!matches(row)) continue
      this.rows.delete(key)
      deleted += 1
    }
    return deleted
  }
}
