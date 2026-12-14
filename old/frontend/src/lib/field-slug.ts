import { m } from '#/paraglide/messages.js'

export { FIELD_NAME_MAX_LENGTH } from '@lowcodejs/shared'
export const FIELD_SLUG_MAX_LENGTH = 80
export const FIELD_SLUG_MIN_LENGTH = 2
export const FIELD_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Slug without accents, lowercase, only `a-z0-9` separated by a single hyphen and with no hyphen
 * at the ends. It is the local preview; the backend is the source of truth.
 */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function normalizeFieldSlug(value: string): string {
  return slugify(value).slice(0, FIELD_SLUG_MAX_LENGTH).replace(/^-|-$/g, '')
}

/**
 * The slug the person is typing: the same rule, but one trailing hyphen stays,
 * since the next letter comes right after it. Stripping it on every key turned
 * "meu-slug" into "meuslug"; a hyphen left at the end fails the pattern on
 * submit like any other invalid slug.
 */
export function normalizeTypedSlug(value: string): string {
  const slug = normalizeFieldSlug(value)
  if (slug && /[^a-z0-9]$/i.test(value)) return `${slug}-`
  return slug
}

export function getFieldSlugError(slug: string): string | undefined {
  if (slug.length < FIELD_SLUG_MIN_LENGTH) {
    return m.fields_slug_min_length({ min: FIELD_SLUG_MIN_LENGTH })
  }

  if (slug.length > FIELD_SLUG_MAX_LENGTH) {
    return m.fields_slug_max_length({ max: FIELD_SLUG_MAX_LENGTH })
  }

  if (!FIELD_SLUG_PATTERN.test(slug)) {
    return m.fields_slug_pattern()
  }

  return undefined
}
