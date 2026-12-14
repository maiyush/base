import { FIELD_TYPE } from '#/lib/entity'
import type { FieldType } from '#/lib/entity'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

/**
 * TypeScript type of each field, as text, for the Monaco IntelliSense. Follows
 * `RowFieldValueMap` (the RESPONSE side: it is what the script reads in `doc`), and is
 * total over `FIELD_TYPE` -- a new field type in the enum breaks the build
 * here instead of falling into a silent `any`.
 *
 * Three entries were wrong: RELATIONSHIP, FILE and USER said `string`, but
 * all three arrive as a list.
 */
export const FIELD_TYPE_TO_TS: Record<FieldType, string> = {
  [FIELD_TYPE.TEXT_SHORT]: 'string | null',
  [FIELD_TYPE.TEXT_LONG]: 'string | null',
  [FIELD_TYPE.HTML_CONTENT]: 'string | null',
  [FIELD_TYPE.DROPDOWN]: 'string[]',
  [FIELD_TYPE.CATEGORY]: 'string[]',
  [FIELD_TYPE.DATE]: 'string | null',
  [FIELD_TYPE.RELATIONSHIP]: 'Array<{ _id: string }>',
  [FIELD_TYPE.FILE]:
    'Array<{ _id: string; url: string; originalName: string }>',
  [FIELD_TYPE.USER]: 'Array<{ _id: string; name: string; email: string }>',
  [FIELD_TYPE.USER_GROUP]: 'Array<{ _id: string; name: string; slug: string }>',
  [FIELD_TYPE.FIELD_GROUP]: 'Array<{ _id: string }>',
  [FIELD_TYPE.REACTION]:
    '{ _likeCount: number; _unlikeCount: number; _userReaction: string | null }',
  [FIELD_TYPE.EVALUATION]:
    '{ _average: number; _count: number; _userValue: number | null }',

  // NATIVE
  [FIELD_TYPE.IDENTIFIER]: 'string',
  [FIELD_TYPE.CREATOR]: '{ _id: string; name: string; email: string }',
  [FIELD_TYPE.UPDATER]: '{ _id: string; name: string; email: string } | null',
  [FIELD_TYPE.CREATED_AT]: 'string | null',
  [FIELD_TYPE.UPDATED_AT]: 'string | null',
  [FIELD_TYPE.TRASHED_AT]: 'string | null',
  [FIELD_TYPE.STATUS]: 'string',
}

export function getFieldTsType(field: WorkspaceFieldShowResponse): string {
  return FIELD_TYPE_TO_TS[field.type]
}

/** The slug as a variable name: hyphen becomes `_`. */
export function normalizeSlug(slug: string): string {
  return slug.replace(/-/g, '_')
}

/** The original slug (with hyphen) and, when it differs, the normalized one (with `_`). */
export function slugVariants(slug: string): Array<string> {
  const normalized = normalizeSlug(slug)
  if (normalized === slug) return [slug]
  return [slug, normalized]
}

/**
 * The table field.get()/field.set() overloads, one per slug (original
 * and normalized), in the format `signature` builds.
 */
function fieldOverloads(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  signature: (slug: string, tsType: string) => string,
): string {
  const overloads: Array<string> = []

  for (const field of fields) {
    const tsType = getFieldTsType(field)
    for (const slug of slugVariants(field.slug)) {
      overloads.push(signature(slug, tsType))
    }
  }

  return overloads.join('\n')
}

/**
 * Generates a union type of all field slugs for autocomplete
 */
export function generateFieldSlugsType(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): string {
  if (fields.length === 0) {
    return 'type FieldSlug = string;'
  }

  const slugs = new Set<string>()
  for (const field of fields) {
    for (const slug of slugVariants(field.slug)) {
      slugs.add(`'${slug}'`)
    }
  }

  return `type FieldSlug = ${Array.from(slugs).join(' | ')};`
}

/**
 * Generates complete dynamic TypeScript declarations for a table
 */
export function generateDynamicTypes(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): string {
  const fieldGetOverloads = fieldOverloads(
    fields,
    (slug, tsType) => `  get(slug: '${slug}'): ${tsType};`,
  )
  const fieldSetOverloads = fieldOverloads(
    fields,
    (slug, tsType) => `  set(slug: '${slug}', value: ${tsType}): void;`,
  )
  const fieldSlugsType = generateFieldSlugsType(fields)

  // Generate field slug constants for autocomplete suggestions
  const fieldSlugsConst = fields
    .map((f) => `  '${f.slug}': '${f.slug}'`)
    .join(',\n')

  return `
// Available field slugs for this table
${fieldSlugsType}

// Field slug constants for autocomplete
declare const FIELD_SLUGS: {
${fieldSlugsConst}
};

// Dynamic field.get() and field.set() overloads for this table
type FieldApiDynamic = {
${fieldGetOverloads}
  get(slug: string): ScriptFieldValue;
${fieldSetOverloads}
  set(slug: string, value: ScriptFieldValue): void;
  getAll(): ScriptDocument;
}

// Re-declare field with dynamic overloads
declare const field: FieldApiDynamic;
`
}
