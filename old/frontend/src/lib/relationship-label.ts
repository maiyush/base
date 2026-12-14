import type { RowLooseValue } from '#/lib/row-read'
import { textOf } from '#/lib/text-of'
import { m } from '#/paraglide/messages.js'
import type {
  FieldConfigurationRelationship,
  JsonObject,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'
import { OBJECT_ID_REGEX } from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'
import {
  looseFirst,
  looseItems,
  looseList,
  looseRecord,
  looseScalar,
} from './row-read'

const DEFAULT_SEPARATOR = ' - '

/** UUID (v4) or ObjectId: identifier formats that must never become a label. */
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isIdLike(value: string): boolean {
  return UUID_REGEX.test(value) || OBJECT_ID_REGEX.test(value)
}

/** Keys that usually hold the "title" of a related record. */
const DISPLAY_KEYS: ReadonlyArray<string> = [
  'name',
  'nome',
  'title',
  'titulo',
  'título',
  'label',
  'slug',
  'email',
]

/** Native/system fields that do not work as a label. */
const NATIVE_KEYS = new Set([
  '_id',
  'id',
  '__v',
  'createdAt',
  'updatedAt',
  'trashed',
  'trashedAt',
])

function scalarToString(value: RowLooseValue): string {
  const scalar = looseScalar(value)
  if (scalar === null) return ''
  const str = String(scalar)
  // Raw identifiers (UUID/ObjectId) are not a title; suppress them so as not to
  // show the related record ID instead of the name.
  if (isIdLike(str)) return ''
  return str
}

/**
 * DROPDOWN fields store the option `id` in the record; the visible text comes from the
 * options list configured on the field (`field.dropdown`). Translates each id to
 * its label. Ids without a matching option are omitted (we never show
 * the raw id).
 */
function resolveDropdownValue(
  value: RowLooseValue,
  options: Array<WorkspaceFieldDropdownResponse>,
): string {
  return looseItems(value)
    .map((id) => {
      if (id === null || id === undefined) return ''
      const option = options.find((item) => item.id === textOf(id))
      return option?.label ?? ''
    })
    .filter((label) => label !== '')
    .join(', ')
}

/**
 * Extracts a readable label from an already populated related record object,
 * when the label path points directly to the relationship (instead of
 * walking to a scalar field). Tries the most common "title" keys and, as a
 * last resort, the first non-native scalar field.
 */
function pickObjectDisplay(obj: JsonObject): string {
  for (const key of DISPLAY_KEYS) {
    const resolved = resolveTerminal(obj[key])
    if (resolved !== '') return resolved
  }

  for (const [key, value] of Object.entries(obj)) {
    if (NATIVE_KEYS.has(key)) continue
    const resolved = scalarToString(value)
    if (resolved !== '') return resolved
  }

  return ''
}

/**
 * Converts the final value of a path into a display string:
 * - scalars become text (raw IDs are suppressed);
 * - populated objects (relationships) are resolved to their title;
 * - arrays join the resolved values by comma (multiple dropdown or
 *   populated multiple relationship).
 */
function resolveTerminal(value: RowLooseValue): string {
  if (value === null || value === undefined) return ''

  const list = looseList(value)
  if (list) {
    return list
      .map((item) => resolveTerminal(item))
      .filter((resolved) => resolved !== '')
      .join(', ')
  }

  const record = looseRecord(value)
  if (record) return pickObjectDisplay(record)

  return scalarToString(value)
}

/**
 * Resolves a dot-separated path (e.g. "nome", "categoria.nome",
 * "fornecedor.cidade.uf") against an already populated related row (record).
 *
 * Relationships are stored as arrays of populated objects; at each
 * intermediate relationship hop, we take the first element of the array.
 * On the final value:
 * - DROPDOWN fields have the option id translated to the label (needs
 *   `fields`, the field definitions of the related table);
 * - populated objects (relationships) are resolved to their title;
 * - arrays of scalars (e.g. multiple dropdown) are joined by comma.
 *
 * Raw identifiers (UUID/ObjectId) are never shown; when a path
 * ends in an unpopulated relationship, or in a dropdown whose option was not
 * found, we return empty instead of the id.
 */
export function resolveRelationshipValue(
  source: RowLooseValue,
  path: string,
  fields?: Array<WorkspaceFieldShowResponse>,
): string {
  if (!path) return ''

  const keys = path.split('.')
  let current: RowLooseValue = source
  let currentFields: Array<WorkspaceFieldShowResponse> | undefined = fields
  let terminalField: WorkspaceFieldShowResponse | undefined

  for (const [index, key] of keys.entries()) {
    const record = looseRecord(looseFirst(current))
    if (!record) return ''

    const field = currentFields?.find((item) => item.slug === key)
    current = record[key]

    if (index === keys.length - 1) {
      terminalField = field
    } else {
      // The fields of nested tables are not available on the client;
      // we continue without field context from the next hop on (populated objects
      // are resolved by heuristics).
      currentFields = undefined
    }
  }

  if (terminalField?.type === FIELD_TYPE.DROPDOWN) {
    return resolveDropdownValue(current, terminalField.dropdown ?? [])
  }

  return resolveTerminal(current)
}

/**
 * Computes the display label of a relationship option.
 *
 * - If `customLabel` is on and there are `labelParts`, builds the label
 *   by resolving each path and joining with `labelSeparator`.
 * - Otherwise, uses the legacy behavior: `row[relConfig.field.slug]`.
 * - Final fallback: `Sem título`. The raw `_id` as a label says nothing
 *   to whoever chooses, and it showed for every record without the label field.
 */
export function resolveRelationshipLabel(
  row: WorkspaceRowShowResponse,
  relConfig: FieldConfigurationRelationship | null | undefined,
  fields?: Array<WorkspaceFieldShowResponse>,
): string {
  const fallback = m.common_untitled()
  if (!relConfig) return fallback

  if (
    relConfig.customLabel &&
    relConfig.labelParts &&
    relConfig.labelParts.length > 0
  ) {
    const separator = relConfig.labelSeparator ?? DEFAULT_SEPARATOR
    const parts = relConfig.labelParts
      .map((part) => resolveRelationshipValue(row, part.path, fields))
      .filter((value) => value !== '')
    if (parts.length > 0) return parts.join(separator)
  }

  let single = ''
  if (relConfig.field?.slug) {
    single = resolveRelationshipValue(row, relConfig.field.slug, fields)
  }

  if (single !== '') return single
  return fallback
}
