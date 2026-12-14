import { Slug } from '@lowcodejs/shared'
import type { JsonObject, RowGuardSettings } from '@lowcodejs/shared'

import { withDefault, z } from '#core/validator'

/**
 * Row Access Control: settings schema (v3, group-keyed)
 *
 * Replaces roleMatrix (Record<value, ROLE[]>) with groupMatrix
 * (Record<value, string[]>) where string[] = group ids.
 *
 * Anti-lockout: NOT enforced by the schema (group ids are per-instance
 * and are not known at schema time). The privileged bypass in
 * RowAccessGuardService ensures MASTER/ADMINISTRATOR are never locked out.
 *
 * Invariants (validated here and by guard.onTableBound):
 *  - visibility.values: 2..8 unique values, UPPER_SNAKE_CASE
 *  - visibility.defaultValue: belongs to visibility.values
 *  - visibility.groupMatrix: covers every value of visibility.values
 *  - dateWindow.mode='off' means "do not filter"
 *
 * **Validation runs on write, not on read.** The guard reads settings in
 * synchronous methods (`canRead`, `adjustListQuery`) on every request; the
 * checking is done by the configuration route and `onTableBound`, and the read
 * only completes what is missing with `completeRowAccessSettings` and the
 * guard's reader.
 */

const VISIBILITY_VALUE_REGEX = /^[A-Z][A-Z0-9_]*$/

/** ISO 8601 stamp with time. */
const ISO_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

/** The pieces of the row access settings schema and the completion of a stored settings object. */
export class RowAccessSettingsSchema {
  static readonly visibilityValue = () => {
    return z.string().min(1).max(32).regex(VISIBILITY_VALUE_REGEX)
  }

  static readonly fieldSlug = () => {
    return z.string().min(1).max(255).regex(Slug.PATTERN)
  }

  /**
   * Completes what is missing in the stored settings, **without validating**: only the
   * `fieldVisibility` key, which an earlier version of the plugin did not store. Returns the
   * JSON, and not `RowAccessSettings`: whoever types it is the validator, on write, or the
   * guard's reader, on the synchronous read.
   */
  static readonly completeRowAccessSettings = (raw: JsonObject): JsonObject => {
    const settings: JsonObject = { ...raw }
    if (!settings.fieldVisibility) {
      settings.fieldVisibility = {
        ...DEFAULT_ROW_ACCESS_SETTINGS.fieldVisibility,
      }
    }
    return settings
  }
}

/**
 * The invariants between fields of `visibility`, one per guilty field: each
 * issue carries the `path` of the field it points to, so the error comes out
 * where the user fixes it. They only apply with the section enabled.
 */
const visibilitySettings = z
  .object({
    enabled: z.boolean(),
    fieldSlug: RowAccessSettingsSchema.fieldSlug().default('visibility'),
    values: z
      .array(RowAccessSettingsSchema.visibilityValue())
      .min(2)
      .max(8)
      .refine((list) => new Set(list).size === list.length, {
        params: { rule: 'array.distinct' },
      }),
    /**
     * Map value -> ids of the groups that may see rows with that value.
     * String[] = group ids (per-instance). Empty = no group sees it.
     *
     * The key is not validated by the schema, and it does not need to be: the
     * refinement below already requires every key to be in `values`, which in
     * turn are UPPER_SNAKE_CASE.
     */
    groupMatrix: z.record(z.string(), z.array(z.string().max(255))),
    defaultValue: RowAccessSettingsSchema.visibilityValue(),
  })
  .superRefine((visibility, context) => {
    if (!visibility.enabled) return

    if (!visibility.values.includes(visibility.defaultValue)) {
      context.addIssue({
        code: 'custom',
        input: visibility.defaultValue,
        path: ['defaultValue'],
        params: {
          rule: 'defaultValueInValues',
          value: visibility.defaultValue,
        },
      })
    }

    for (const each of visibility.values) {
      if (each in visibility.groupMatrix) continue

      context.addIssue({
        code: 'custom',
        input: visibility.groupMatrix,
        path: ['groupMatrix'],
        params: { rule: 'groupMatrixCoversValues', value: each },
      })
    }

    for (const key of Object.keys(visibility.groupMatrix)) {
      if (visibility.values.includes(key)) continue

      context.addIssue({
        code: 'custom',
        input: visibility.groupMatrix,
        path: ['groupMatrix'],
        params: { rule: 'groupMatrixKeyInValues', key },
      })
    }
  })

const creatorBypassSettings = z.object({ enabled: z.boolean() })

/**
 * Visibility by USER_GROUP field: `fieldSlug` points to a USER_GROUP field
 * of the table. The row is visible/editable only if some group of the
 * user (`ctx.groupIds` closure) is among the groups stored in the field.
 * Coexists with `visibility` (groupMatrix) by AND.
 */
const fieldVisibilitySettings = z
  .object({
    enabled: z.boolean(),
    // Optional, and not with a `''` default: when `enabled`, the refinement is
    // what requires it.
    fieldSlug: z.string().max(255).optional(),
  })
  .superRefine((fieldVisibility, context) => {
    if (!fieldVisibility.enabled) return
    if (
      typeof fieldVisibility.fieldSlug === 'string' &&
      Slug.PATTERN.test(fieldVisibility.fieldSlug)
    ) {
      return
    }

    context.addIssue({
      code: 'custom',
      input: fieldVisibility.fieldSlug,
      path: ['fieldSlug'],
      params: { rule: 'slugWhenEnabled' },
    })
  })

export const dateWindowSettingsSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('off') }),
  z.object({
    mode: z.literal('createdAt-sliding'),
    slidingDays: z.number().int().positive().max(3650),
  }),
  z.object({
    mode: z.literal('createdAt-fixed'),
    fixedFrom: z.string().max(64).regex(ISO_DATETIME_REGEX).nullable(),
    fixedTo: z.string().max(64).regex(ISO_DATETIME_REGEX).nullable(),
  }),
  z.object({
    mode: z.literal('field-range'),
    validFromSlug: RowAccessSettingsSchema.fieldSlug(),
    validUntilSlug: RowAccessSettingsSchema.fieldSlug(),
  }),
])

export const RowAccessSettingsConfigureValidator = z.object({
  visibility: visibilitySettings,
  // Backward compat: settings persisted before this feature do not have the key.
  // The disabled default keeps the previous behaviour without a migration.
  fieldVisibility: withDefault(fieldVisibilitySettings, {
    enabled: false,
    fieldSlug: '',
  }),
  creatorBypass: creatorBypassSettings,
  dateWindow: dateWindowSettingsSchema,
})

export type RowAccessSettings = z.infer<
  typeof RowAccessSettingsConfigureValidator
>
export type DateWindowSettings = RowAccessSettings['dateWindow']
export type VisibilitySettings = RowAccessSettings['visibility']
export type FieldVisibilitySettings = RowAccessSettings['fieldVisibility']

// ── Defaults ──────────────────────────────────────────────────────────────────

export const DEFAULT_VISIBILITY_VALUES = [
  'PUBLIC',
  'INTERNAL',
  'RESTRICTED',
  'CONFIDENTIAL',
] as const

/**
 * The default groupMatrix uses placeholder strings (IDs that do not actually exist).
 * In practice, the operator configures it with the real group IDs on activation.
 * The privileged bypass (isPrivileged) ensures MASTER/ADMIN have access
 * regardless of groupMatrix.
 *
 * NOTE: this default is only used in tests and as a parsing fallback.
 * In production, the operator MUST configure real IDs via configure-table-scope.
 */
export const DEFAULT_GROUP_MATRIX: Record<string, string[]> = {
  PUBLIC: [],
  INTERNAL: [],
  RESTRICTED: [],
  CONFIDENTIAL: [],
}

export const DEFAULT_ROW_ACCESS_SETTINGS: RowAccessSettings = {
  visibility: {
    enabled: true,
    fieldSlug: 'visibility',
    values: [...DEFAULT_VISIBILITY_VALUES],
    groupMatrix: DEFAULT_GROUP_MATRIX,
    defaultValue: 'PUBLIC',
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  creatorBypass: { enabled: true },
  dateWindow: { mode: 'off' },
}

/**
 * The stored settings (extension JSON) read into `RowAccessSettings` in the
 * guard's synchronous read, without the validator: a missing key or one of another shape
 * falls back to the default. It is the boundary of the stored JSON (`typescript.md` §2.1).
 */
export class RowAccessSettingsReader {
  /** Missing settings or `{}`: the bind may arrive before any config. */
  static isEmpty(raw: RowGuardSettings): boolean {
    return !raw || Object.keys(raw).length === 0
  }

  static parse(raw: RowGuardSettings): RowAccessSettings {
    if (RowAccessSettingsReader.isEmpty(raw)) return DEFAULT_ROW_ACCESS_SETTINGS

    const settings = RowAccessSettingsSchema.completeRowAccessSettings(raw)
    const fallback = DEFAULT_ROW_ACCESS_SETTINGS
    const visibility = RowAccessSettingsReader.objectAt(settings.visibility)
    const fieldVisibility = RowAccessSettingsReader.objectAt(
      settings.fieldVisibility,
    )
    const creatorBypass = RowAccessSettingsReader.objectAt(
      settings.creatorBypass,
    )

    let fieldSlug: string | undefined = undefined
    if (typeof fieldVisibility.fieldSlug === 'string') {
      fieldSlug = fieldVisibility.fieldSlug
    }

    return {
      visibility: {
        enabled: RowAccessSettingsReader.booleanAt(
          visibility.enabled,
          fallback.visibility.enabled,
        ),
        fieldSlug: RowAccessSettingsReader.stringAt(
          visibility.fieldSlug,
          fallback.visibility.fieldSlug,
        ),
        values:
          RowAccessSettingsReader.stringsAt(visibility.values) ??
          fallback.visibility.values,
        groupMatrix:
          RowAccessSettingsReader.matrixAt(visibility.groupMatrix) ??
          fallback.visibility.groupMatrix,
        defaultValue: RowAccessSettingsReader.stringAt(
          visibility.defaultValue,
          fallback.visibility.defaultValue,
        ),
      },
      fieldVisibility: {
        enabled: RowAccessSettingsReader.booleanAt(
          fieldVisibility.enabled,
          fallback.fieldVisibility.enabled,
        ),
        fieldSlug,
      },
      creatorBypass: {
        enabled: RowAccessSettingsReader.booleanAt(
          creatorBypass.enabled,
          fallback.creatorBypass.enabled,
        ),
      },
      dateWindow: RowAccessSettingsReader.dateWindowAt(settings.dateWindow),
    }
  }

  /** The stored time window, by `mode`; an unknown shape is `off`. */
  private static dateWindowAt(value: unknown): DateWindowSettings {
    const window = RowAccessSettingsReader.objectAt(value)
    if (window.mode === 'createdAt-sliding') {
      if (typeof window.slidingDays !== 'number') return { mode: 'off' }
      return { mode: 'createdAt-sliding', slidingDays: window.slidingDays }
    }
    if (window.mode === 'createdAt-fixed') {
      return {
        mode: 'createdAt-fixed',
        fixedFrom: RowAccessSettingsReader.stringAt(window.fixedFrom, null),
        fixedTo: RowAccessSettingsReader.stringAt(window.fixedTo, null),
      }
    }
    if (window.mode === 'field-range') {
      return {
        mode: 'field-range',
        validFromSlug: RowAccessSettingsReader.stringAt(
          window.validFromSlug,
          '',
        ),
        validUntilSlug: RowAccessSettingsReader.stringAt(
          window.validUntilSlug,
          '',
        ),
      }
    }
    return { mode: 'off' }
  }

  /** The object stored under a key, or `{}` for any other shape. */
  private static objectAt(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return {}
    }
    return { ...value }
  }

  private static booleanAt(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') return value
    return fallback
  }

  private static stringAt<F extends string | null>(
    value: unknown,
    fallback: F,
  ): string | F {
    if (typeof value === 'string') return value
    return fallback
  }

  private static stringsAt(value: unknown): string[] | null {
    if (!Array.isArray(value)) return null
    const list: unknown[] = value
    return list.filter((item): item is string => typeof item === 'string')
  }

  private static matrixAt(value: unknown): Record<string, string[]> | null {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return null
    }
    const matrix: Record<string, string[]> = {}
    for (const [key, groups] of Object.entries(value)) {
      matrix[key] = RowAccessSettingsReader.stringsAt(groups) ?? []
    }
    return matrix
  }
}
