import { left, right, RowValues, Slug, TableSlug } from '@lowcodejs/shared'
import type { Either } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import slugify from 'slugify'

import { ObjectIds } from '#repositories/shared/object-id'
import { DateContract } from '#services/date/date.contract'

export type SlugResolveInput = {
  readonly name: string
  readonly slug?: string | null
}

export type SlugResolveResult = {
  readonly slug: string
  readonly error: string | null
}

/** The name does not yield a table slug; `message` is the `Slug.error` sentence. */
export type TableSlugRefusal = {
  readonly code: 'INVALID_TABLE_SLUG'
  readonly message: string
}

const MAX_UNIQUE_ATTEMPTS = 1000

/**
 * Slug/textual key generation and validation. Single source; before, the backend
 * had `FieldSlug` (core) plus 7 different combinations of inline
 * `slugify()` options spread over 17 files, 6 of them without `strict: true`
 * (letting `. : $ * _ ~ ( ) ' " !
 * @ ` through), the defect that migration 29
 * repairs).
 */
@Service()
export default class SlugService {
  constructor(private readonly date: DateContract) {}

  /**
   * The text of the value of the field that names the row, where the slug comes from. A list becomes
   * the items separated by commas (the former `String()`); a document, the
   * `_id`; what has no text, `''`.
   */
  sourceText(value: unknown): string {
    const scalar = RowValues.scalarText(value)
    if (scalar !== null) return scalar
    const items = RowValues.listOrNull(value)
    if (items) return items.map((item) => this.sourceText(item)).join(',')
    return ObjectIds.idOfOrNull(value) ?? ''
  }

  /** Canonical slug: lowercase, `strict`, collapsed hyphens, clamped at 80. */
  normalize(value: string): string {
    return slugify(value, {
      lower: true,
      strict: true,
      trim: true,
    })
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, Slug.MAX_LENGTH)
      .replace(/^-|-$/g, '')
  }

  /** Error message in PT-BR, or `null` when the slug is valid. */
  getError(slug: string): string | null {
    return Slug.error(slug)
  }

  /** Derives the slug from `{ name, slug? }` and validates it right away. */
  resolve(payload: SlugResolveInput): SlugResolveResult {
    const raw = payload.slug?.trim() || payload.name
    const slug = this.normalize(raw)

    return { slug, error: this.getError(slug) }
  }

  /** Disambiguates against an existing list with a `-N` suffix. */
  unique(
    name: string,
    existingSlugs: ReadonlyArray<string>,
    fallback: string = 'campo',
  ): string {
    const base = this.normalize(name) || fallback
    const used = new Set(existingSlugs)

    if (!used.has(base)) return base

    for (let index = 2; index < MAX_UNIQUE_ATTEMPTS; index++) {
      const suffix = `-${index}`
      const head = base
        .slice(0, Slug.MAX_LENGTH - suffix.length)
        .replace(/-$/g, '')
      const candidate = `${head}${suffix}`

      if (!used.has(candidate)) return candidate
    }

    const head = base.slice(0, Slug.MAX_LENGTH - 5).replace(/-$/g, '')
    return `${head}-${this.date.now().getTime().toString().slice(-4)}`
  }

  /**
   * A canonical, validated and free table slug: `base` is `normalize(name)` and
   * `taken` the table slugs starting with it (`TableRepository.slugsStartingWith`).
   *
   * Normalizing does **not** validate: `{"name":"___"}` comes out as an empty slug,
   * and a table with `slug: ''` breaks every `/tables/:slug` route. A prefix and not
   * equality in `taken`: `unique` disambiguates with a `-N` suffix and needs to see
   * `cliente-2` so as not to return it again. A reserved slug counts as taken: it
   * comes out with a suffix (`paginated-2`).
   */
  uniqueTableSlug(
    base: string,
    taken: ReadonlyArray<string>,
  ): Either<TableSlugRefusal, string> {
    const error = Slug.error(base)
    if (error) return left({ code: 'INVALID_TABLE_SLUG', message: error })
    return right(this.unique(base, [...taken, ...TableSlug.RESERVED]))
  }

  /**
   * The shareable slugs of the rows that do not have one yet: each text becomes a
   * unique slug against the `used` and the ones already given in this call. A value that is not
   * text nor a number stays without a slug.
   */
  fillRowSlugs(
    sources: ReadonlyArray<{ readonly id: string; readonly value: unknown }>,
    used: ReadonlyArray<string>,
  ): Array<{ id: string; slug: string }> {
    const taken = [...used]
    const slugs: Array<{ id: string; slug: string }> = []
    for (const row of sources) {
      const scalar = RowValues.scalarOrNull(row.value)
      if (scalar === null) continue
      const slug = this.unique(String(scalar), taken)
      taken.push(slug)
      slugs.push({ id: row.id, slug })
    }
    return slugs
  }

  /**
   * The shareable slugs of all rows, redone from scratch: empty or absent text
   * clears (`null`). Against a `Set`: only on collision does the candidate list
   * go to `unique`, and passing all of them on each row was quadratic.
   */
  regenerateRowSlugs(
    sources: ReadonlyArray<{ readonly id: string; readonly value: unknown }>,
  ): Array<{ id: string; slug: string | null }> {
    const used = new Set<string>()
    return sources.map((row) => {
      const text = RowValues.filledText(row.value)
      if (text === null) return { id: row.id, slug: null }
      let slug = this.unique(text, [])
      if (used.has(slug)) {
        const taken = [...used].filter((item) => item.startsWith(slug))
        slug = this.unique(text, taken)
      }
      used.add(slug)
      return { id: row.id, slug }
    })
  }

  /**
   * The first `"<nome> N"` (N from 2) whose slug `isTaken` says is free.
   * Disambiguates the **name**, with a space, for whoever queries the database (clone,
   * repository installation). `maxLength` cuts the name so the suffix fits;
   * once `maxAttempts` run out, returns the last attempt. The name without a suffix
   * is not checked: the caller already knows whether it collides.
   */
  async uniqueAsync(
    name: string,
    isTaken: (slug: string) => Promise<boolean>,
    options: { maxLength?: number; maxAttempts?: number } = {},
  ): Promise<string> {
    const maxAttempts = options.maxAttempts ?? Number.POSITIVE_INFINITY
    let candidate = name

    for (let attempt = 2; attempt <= maxAttempts; attempt += 1) {
      candidate = this.suffixed(name, attempt, options.maxLength)
      if (!(await isTaken(this.normalize(candidate)))) return candidate
    }

    return candidate
  }

  /** `"Contatos" -> "Contatos 2"`, cutting the name if the suffix overflows. */
  private suffixed(name: string, attempt: number, maxLength?: number): string {
    const tail = ` ${attempt}`
    if (maxLength === undefined) return `${name}${tail}`
    const room = maxLength - tail.length
    if (name.length <= room) return `${name}${tail}`
    return `${name.slice(0, room).trimEnd()}${tail}`
  }

  /** Document access key: hyphen becomes underscore. */
  toKey(slug: string): string {
    return slug.replace(/-/g, '_')
  }

  /** ASCII fallback for a header/file name (NFKD + strips diacritics). */
  toAscii(value: string): string {
    return value
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^ -~]/g, '_')
      .replace(/"/g, '')
  }
}
