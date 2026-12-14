import type {
  ConditionalFieldRule,
  ConditionalFieldsConfig,
} from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'

/**
 * The conditional-field rules of each table (`domain.md` §5): one config per
 * table in the current plane.
 */
export abstract class ConditionalFieldsConfigRepository {
  /** Without a stored config, an empty one (`rules: []`), never `null`. */
  abstract findByTable(
    tableId: string,
    tableSlug: string,
  ): Promise<ConditionalFieldsConfig>

  /** Writes the table's rules, creating the config when missing. */
  abstract save(
    config: ConditionalFieldsConfig,
  ): Promise<ConditionalFieldsConfig>

  /**
   * Takes the field out of the table's config: the rule that **starts** from
   * it leaves whole (without a source it cannot fire) and its id leaves the
   * targets of the others. How many configs changed.
   */
  abstract forgetField(params: {
    tableSlug: string
    fieldId: string
  }): Promise<number>

  /** Deletes the table's config. How many went. */
  abstract deleteForTable(tableSlug: string): Promise<number>

  /**
   * The rules without the field, as `forgetField` writes them: one rule set,
   * so both implementations forget the same way.
   */
  protected withoutField(
    rules: ReadonlyArray<ConditionalFieldRule>,
    fieldId: string,
  ): ConditionalFieldRule[] {
    return rules
      .filter((rule) => rule.sourceFieldId !== fieldId)
      .map((rule) => ({
        ...rule,
        showFieldIds: rule.showFieldIds.filter((id) => id !== fieldId),
        hideFieldIds: rule.hideFieldIds.filter((id) => id !== fieldId),
      }))
  }
}
