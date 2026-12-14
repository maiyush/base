import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'

/** A field the configs may point to, by id and, when known, by slug. */
export type CascadeDropdownFieldRef = {
  readonly tableSlug: string
  readonly fieldId: string
  readonly fieldSlug?: string
}

/**
 * The cascade configs of the current plane (`domain.md` §5): one per target
 * relationship field.
 */
export abstract class CascadeDropdownConfigRepository {
  /**
   * The config of the target field. The field id is unique: matching the
   * table slug too orphaned the config when the table was renamed; the stored
   * slug is only informative and `save` updates it.
   */
  abstract findByTarget(
    targetTableSlug: string,
    targetFieldId: string,
  ): Promise<CascadeDropdownConfig | null>

  /** Writes the config of the target field, creating it when missing. */
  abstract save(data: CascadeDropdownConfig): Promise<CascadeDropdownConfig>

  /**
   * Deletes every config that points to the field, as target, parent, child
   * or filter. How many went.
   */
  abstract deleteForField(ref: CascadeDropdownFieldRef): Promise<number>

  /**
   * Deletes every config that touches the table, on either side. A deleted
   * table takes all its fields at once: one query instead of one per field.
   * How many went.
   */
  abstract deleteForTable(tableSlug: string): Promise<number>
}
