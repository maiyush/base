import type { Merge } from '@lowcodejs/shared'

/** State of a type pair in the compatibility matrix. */
export type CompatStatus = 'ok' | 'warning' | 'error'

/**
 * Explicit conversion, when the value alone does not decide.
 *
 * Deliberately small: almost every conversion is deduced from the type pair
 * by the matrix. What remains is what the data cannot reveal: is `03/04/2021`
 * April 3rd or March 4th? Only the operator knows.
 */
export type Transform = {
  dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'
  /** Trims whitespace at the ends before storing. */
  trim?: boolean
}

/** The minimum to create a field at the target from a source field. */
export type PlanFieldDefinition = {
  name: string
  slug: string
  type: string
  format: string | null
  multiple: boolean
  required: boolean
  dropdown: Array<{ id: string; label: string }> | null
}

export type PlanFieldMapping =
  | { source: string; action: 'map'; target: string; transform?: Transform }
  | { source: string; action: 'create'; as: PlanFieldDefinition }
  | { source: string; action: 'ignore' }

/**
 * Sequential phases. `full` is only valid if every referenced target field
 * already exists or is created in the previous phase.
 */
export type PlanScope = 'table' | 'table+fields' | 'full'

export type PlanTableTarget = { id: string } | { create: true; name: string }

/**
 * The same target, read by the code: each side declares the other's keys
 * as missing, and the present `id` (or `create`) narrows the type without `in`.
 * It stays out of `PlanTableTarget`, which is the HTTP contract format.
 */
export type PlanTableTargetChoice =
  | { id: string; create?: never; name?: never }
  | { create: true; name: string; id?: never }

export type PlanTable = {
  source: { id: string; slug: string; collection: string }
  target: PlanTableTarget
  scope: PlanScope
  fields: PlanFieldMapping[]
  /**
   * Pairing of selection field values: slug of the source field to
   * (option id at the source to option id at the target).
   *
   * It exists because option ids differ between installations, even when
   * the labels are equal. `null` as the value means "do not import this
   * value"; the source string itself means "keep as it is".
   */
  valueMaps?: Record<string, Record<string, string | null>>
  /** Mongo filter in JSON, applied when reading the source. */
  filter?: string | null
}

/**
 * MigrationPlan: the declarative plan.
 *
 * It is a persisted document, not screen state: the user builds the pairing,
 * saves, runs the dry-run, adjusts, and only then applies. The screen may close halfway.
 */
export type MigrationPlan = {
  sourceConnectionId: string
  /**
   * Only `merge` exists. We never delete a table, field or record from the target;
   * there is no mirror mode in this version, and there are no plans for one without a
   * conversation about backups first.
   */
  mode: 'merge'
  errorThreshold: number
  tables: PlanTable[]
}

/** Confidence of a pairing suggestion, from 0 to 1. */
export type MatchConfidence = number

export type MatchStrategy =
  'exact-slug' | 'normalized-name' | 'similarity' | 'unmapped'

export type FieldSuggestion = {
  source: string
  target: string | null
  confidence: MatchConfidence
  strategy: MatchStrategy
  compat: CompatStatus
  /** Reason in PT-BR when the pair is not `ok`. */
  reason: string | null
}

export type TableSuggestion = {
  source: string
  target: string | null
  confidence: MatchConfidence
  strategy: MatchStrategy
}

/** Persisted plan, as it comes out of the API. */
export type MigrationPlanView = Merge<
  MigrationPlan,
  {
    _id: string
    targetWorkspace: string | null
    /** Suggestions computed on creation, for the screen to show the confidence. */
    suggestions: Record<string, FieldSuggestion[]>
    createdAt: string
    updatedAt: string
  }
>
