import { left, right } from '../either.js'
import type { Either } from '../either.js'

export type SlugError = { readonly code: 'SLUG_INVALID' }

/**
 * Table, field and workspace slug: lower case, digits and single hyphens, between
 * `MIN_LENGTH` and `MAX_LENGTH`. The limits live here because the module-scope
 * validators need them at import time.
 */
export class Slug {
  static readonly PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  static readonly MIN_LENGTH = 2
  static readonly MAX_LENGTH = 80
  /** The slug that becomes a `_schema` path cannot be empty nor open with `.`/`$`. */
  static readonly UNSAFE_REASON =
    'O slug não pode ser vazio nem conter "." ou "$"'

  private constructor(readonly value: string) {}

  static create(raw: string): Either<SlugError, Slug> {
    if (!Slug.isValid(raw)) return left({ code: 'SLUG_INVALID' })
    return right(new Slug(raw))
  }

  static readonly isValid = (raw: string): boolean => {
    if (raw.length < Slug.MIN_LENGTH) return false
    if (raw.length > Slug.MAX_LENGTH) return false
    return Slug.PATTERN.test(raw)
  }

  /** The broken rule, in PT-BR, or `null` when the slug is valid. */
  static error(raw: string): string | null {
    if (raw.length < Slug.MIN_LENGTH)
      return `O slug deve ter no mínimo ${Slug.MIN_LENGTH} caracteres`
    if (raw.length > Slug.MAX_LENGTH)
      return `O slug deve ter no máximo ${Slug.MAX_LENGTH} caracteres`
    if (!Slug.PATTERN.test(raw))
      return 'Use apenas letras minúsculas, números e hífens, sem acentos ou caracteres especiais'
    return null
  }

  equals(other: Slug): boolean {
    return this.value === other.value
  }
}
