import type { RowValues, RowWatchedValues } from '#/lib/table'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { watchedValueIds } from './row-form-value'

export type ConditionalFieldRule = {
  id: string
  label?: string
  sourceFieldId: string
  sourceFieldSlug: string
  sourceValue: string
  showFieldIds: Array<string>
  hideFieldIds: Array<string>
}

export type ConditionalFieldsConfig = {
  tableId: string
  tableSlug: string
  rules: Array<ConditionalFieldRule>
}

/**
 * The values of a dynamic form **in progress**. The keys are the slugs
 * of the fields, defined at runtime; the value is what that field's control
 * holds, which only becomes payload in `buildPayload`.
 *
 * It is `DeepPartial` because the caller passes the return of `useWatch`/`getValues`, and
 * React Hook Form does not guarantee a key for a field not touched yet, neither at the
 * first level nor inside a FILE value or a group item.
 */
export type ConditionalFormValues = RowWatchedValues

export type ConditionalVisibilityResult = {
  visibleFields: Array<WorkspaceFieldShowResponse>
  hiddenFieldIds: Set<string>
  activeRuleIds: Set<string>
  conditionalFieldIds: Set<string>
}

export type ConditionalFieldRuleConflict = {
  fieldId: string
  ruleIds: [string, string]
  reason: 'same-rule'
}

export function doesConditionalRuleMatch(
  rule: ConditionalFieldRule,
  values: ConditionalFormValues,
): boolean {
  const valueIds = watchedValueIds(values[rule.sourceFieldSlug])
  return valueIds.includes(rule.sourceValue)
}

export function getConditionalFieldIds(
  rules: Array<ConditionalFieldRule>,
): Set<string> {
  const ids = new Set<string>()

  for (const rule of rules) {
    for (const fieldId of rule.showFieldIds) ids.add(fieldId)
    for (const fieldId of rule.hideFieldIds) ids.add(fieldId)
  }

  return ids
}

export function findConditionalRuleConflicts(
  rules: Array<ConditionalFieldRule>,
): Array<ConditionalFieldRuleConflict> {
  const conflicts: Array<ConditionalFieldRuleConflict> = []

  for (const rule of rules) {
    const sameRuleTargets = rule.showFieldIds.filter((fieldId) =>
      rule.hideFieldIds.includes(fieldId),
    )

    for (const fieldId of sameRuleTargets) {
      conflicts.push({
        fieldId,
        ruleIds: [rule.id, rule.id],
        reason: 'same-rule',
      })
    }
  }

  return conflicts
}

export function resolveConditionalVisibility(
  fields: Array<WorkspaceFieldShowResponse>,
  rules: Array<ConditionalFieldRule>,
  values: ConditionalFormValues,
): ConditionalVisibilityResult {
  const conditionalFieldIds = getConditionalFieldIds(rules)
  // Only a field that some rule **shows** starts hidden: it waits for the condition.
  // What the rules only hide is visible until one of them matches; with every
  // target hidden from the start, "Fechado oculta Longo" made Longo vanish forever.
  const hiddenFieldIds = new Set(rules.flatMap((rule) => rule.showFieldIds))
  const activeRuleIds = new Set<string>()

  for (const rule of rules) {
    if (!doesConditionalRuleMatch(rule, values)) continue

    activeRuleIds.add(rule.id)

    for (const fieldId of rule.showFieldIds) {
      hiddenFieldIds.delete(fieldId)
    }

    for (const fieldId of rule.hideFieldIds) {
      hiddenFieldIds.add(fieldId)
    }
  }

  return {
    visibleFields: fields.filter((field) => !hiddenFieldIds.has(field._id)),
    hiddenFieldIds,
    activeRuleIds,
    conditionalFieldIds,
  }
}

export function omitHiddenConditionalValues(
  values: RowValues,
  fields: Array<WorkspaceFieldShowResponse>,
  hiddenFieldIds: Set<string>,
): RowValues {
  const hiddenSlugs = new Set(
    fields
      .filter((field) => hiddenFieldIds.has(field._id))
      .map((field) => field.slug),
  )

  return Object.fromEntries(
    Object.entries(values).filter(([key]) => !hiddenSlugs.has(key)),
  )
}
