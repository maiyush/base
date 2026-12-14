/**
 * The pure part of 83: which fields of a table store CPF, CNPJ or phone
 * (the field format or the configurable rule of the same name) and the `$set` that
 * swaps the masked value for the digits in a row. The traversal of the tables,
 * under both drivers, stays in the migration.
 *
 * A value that is not in the mask (import garbage, free text from before the
 * rule) goes out as it came: `parse` only converts the whole mask, and the
 * migration does not invent digits.
 */

import { MaskedText, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, GroupConfiguration } from '@lowcodejs/shared'
import type { Document } from 'mongodb'

export type MaskedField = {
  readonly slug: string
  /** Field format and rules that store digits only (`CPF`, `IS_CPF`...). */
  readonly keys: ReadonlyArray<string>
}

export type MaskedGroup = {
  readonly slug: string
  readonly fields: ReadonlyArray<MaskedField>
}

export type MaskedTablePlan = {
  readonly fields: ReadonlyArray<MaskedField>
  readonly groups: ReadonlyArray<MaskedGroup>
}

export class MaskedTextRows {
  /** The masked fields of the root and of each group; empty = table left out. */
  static plan(table: {
    readonly fields: ReadonlyArray<Field>
    readonly groups?: ReadonlyArray<GroupConfiguration>
  }): MaskedTablePlan {
    const groups: Array<MaskedGroup> = []
    for (const field of table.fields) {
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const config = (table.groups ?? []).find(
        (group) => group.slug === field.group?.slug,
      )
      if (!config) continue
      const fields = MaskedTextRows.maskedFields(config.fields)
      if (fields.length > 0) groups.push({ slug: field.slug, fields })
    }
    return { fields: MaskedTextRows.maskedFields(table.fields), groups }
  }

  static isEmpty(plan: MaskedTablePlan): boolean {
    return plan.fields.length === 0 && plan.groups.length === 0
  }

  /** The row's `$set`, or `null` when nothing changes (stays out of the write). */
  static rewrite(row: Document, plan: MaskedTablePlan): Document | null {
    const set: Document = {}

    for (const field of plan.fields) {
      const value: unknown = row[field.slug]
      const parsed = MaskedTextRows.parse(field, value)
      if (parsed !== value) set[field.slug] = parsed
    }

    for (const group of plan.groups) {
      const items: unknown = row[group.slug]
      if (!Array.isArray(items)) continue
      let changed = false
      const next = items.map((item: unknown) => {
        if (typeof item !== 'object' || item === null) return item
        const copy: Document = { ...item }
        for (const field of group.fields) {
          const value: unknown = copy[field.slug]
          const parsed = MaskedTextRows.parse(field, value)
          if (parsed === value) continue
          copy[field.slug] = parsed
          changed = true
        }
        return copy
      })
      if (changed) set[group.slug] = next
    }

    if (Object.keys(set).length === 0) return null
    return set
  }

  private static maskedFields(
    fields: ReadonlyArray<Field>,
  ): Array<MaskedField> {
    const masked: Array<MaskedField> = []
    for (const field of fields) {
      if (field.type !== FIELD_TYPE.TEXT_SHORT) continue
      const keys: Array<string> = []
      const rules = (field.validations ?? []).map((v) => v.rule)
      for (const key of [field.format, ...rules]) {
        if (key && MaskedText.has(key)) keys.push(key)
      }
      if (keys.length > 0) masked.push({ slug: field.slug, keys })
    }
    return masked
  }

  private static parse(field: MaskedField, value: unknown): unknown {
    let parsed = value
    for (const key of field.keys) parsed = MaskedText.parse(key, parsed)
    return parsed
  }
}
