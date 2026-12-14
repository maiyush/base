import { FIELD_SLUG_PATTERN } from '#/lib/field-slug'
import { m } from '#/paraglide/messages.js'
import type { JsonObject } from '@lowcodejs/shared'

/**
 * Types shared by the Row Access Control sheet (v3, group-keyed).
 * Mirrors the backend contract: groupMatrix instead of roleMatrix.
 */

export type DateWindowSettings =
  | { readonly mode: 'off' }
  | { readonly mode: 'createdAt-sliding'; readonly slidingDays: number }
  | {
      readonly mode: 'createdAt-fixed'
      readonly fixedFrom: string | null
      readonly fixedTo: string | null
    }
  | {
      readonly mode: 'field-range'
      readonly validFromSlug: string
      readonly validUntilSlug: string
    }

export type VisibilitySettings = {
  readonly enabled: boolean
  readonly fieldSlug: string
  readonly values: Array<string>
  /** value mapped to the groupIds that may see that value */
  readonly groupMatrix: Record<string, Array<string>>
  readonly defaultValue: string
}

/**
 * Visibility by the row's own USER_GROUP field: the row only shows if some
 * group of the user is among the ones saved in the field. Combines with
 * `visibility` by AND.
 */
export type FieldVisibilitySettings = {
  readonly enabled: boolean
  readonly fieldSlug: string
}

export type RowAccessSettings = {
  readonly visibility: VisibilitySettings
  readonly fieldVisibility: FieldVisibilitySettings
  readonly creatorBypass: { readonly enabled: boolean }
  readonly dateWindow: DateWindowSettings
}

export const DEFAULT_VISIBILITY_VALUES = [
  'PUBLIC',
  'INTERNAL',
  'RESTRICTED',
  'CONFIDENTIAL',
] as const

/**
 * The matrix is born with one key per value (empty list = no group sees that
 * value). The backend schema rejects a value without a key, so `{}` would make every
 * new configuration fail validation.
 */
export const DEFAULT_ROW_ACCESS_SETTINGS: RowAccessSettings = {
  visibility: {
    enabled: true,
    fieldSlug: 'visibility',
    values: [...DEFAULT_VISIBILITY_VALUES],
    groupMatrix: Object.fromEntries(
      DEFAULT_VISIBILITY_VALUES.map((value) => [value, []]),
    ),
    defaultValue: 'PUBLIC',
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  creatorBypass: { enabled: true },
  dateWindow: { mode: 'off' },
}

/**
 * Ensures `groupMatrix` covers exactly `values`: the backend `superRefine`
 * rejects both a value without a key and an orphan key.
 */
export function normalizeSettings(
  settings: RowAccessSettings,
): RowAccessSettings {
  const groupMatrix: Record<string, Array<string>> = {}
  for (const value of settings.visibility.values) {
    groupMatrix[value] = settings.visibility.groupMatrix[value] ?? []
  }

  return {
    ...settings,
    visibility: { ...settings.visibility, groupMatrix },
  }
}

/** The error of the field slug typed in the sheet, or `null` when it is valid. */
export function slugError(slug: string): string | null {
  if (FIELD_SLUG_PATTERN.test(slug)) return null
  return m.row_access_slug_error()
}

export const VISIBILITY_VALUE_REGEX = /^[A-Z][A-Z0-9_]*$/
export const MAX_VISIBILITY_VALUES = 8

export function isRowAccessSettings(
  raw: JsonObject | undefined,
): raw is RowAccessSettings {
  return (
    !!raw &&
    raw.visibility !== undefined &&
    raw.creatorBypass !== undefined &&
    raw.dateWindow !== undefined
  )
}
