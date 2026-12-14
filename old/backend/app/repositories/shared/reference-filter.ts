/**
 * Lookup by reference: the value the user typed (or that came from a
 * spreadsheet) may be the id, the name, the slug, the e-mail. No domain rule:
 * e-mail case, trash and plan belong to the caller.
 */

/** The filter by a list of references. */
export class ReferenceFilter {
  /** The trimmed, distinct and non-empty values, in the order they came. */
  static distinctReferences(references: readonly string[]): string[] {
    return [...new Set(references.map((value) => value.trim()))].filter(
      (value) => value.length > 0,
    )
  }

  /**
   * The `$or` that matches each value by any of the keys and, when the value is an
   * ObjectId, by `_id` (which goes last).
   */
  static referenceFilter(
    values: readonly string[],
    keys: readonly string[],
  ): Array<Record<string, unknown>> {
    const or: Array<Record<string, unknown>> = keys.map((key) => ({
      [key]: { $in: values },
    }))
    const ids = values.filter((value) => OBJECT_ID_REGEX.test(value))
    if (ids.length > 0) or.push({ _id: { $in: ids } })
    return or
  }
}
import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
