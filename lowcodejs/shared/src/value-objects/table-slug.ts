import { Slug } from './slug.js'

/**
 * A table's slug: it becomes the collection name (Mongo) or the table name
 * (Postgres) and the `/tables/:slug` segment. Besides every slug's shape, it cannot
 * be a static route segment, or the table is born unreachable.
 */
export class TableSlug {
  /**
   * Static segments of `/tables/*`: `GET /tables/paginated` is the listing,
   * `DELETE /tables/purge` empties the trash.
   */
  static readonly RESERVED: ReadonlyArray<string> = [
    'paginated',
    'empty-trash',
    'bulk-trash',
    'bulk-restore',
    'schema-import',
    'exports',
    'imports',
  ]

  static readonly RESERVED_MESSAGE =
    'Este nome é reservado pelo sistema; escolha outro'

  /**
   * Why `slug` does not work as a table slug, or `null`. `checkReserved`
   * also refuses the reserved segments: create and provisioning
   * always check, update only on rename (an old table that already has the slug
   * stays editable).
   */
  static error(
    slug: string,
    options: { readonly checkReserved: boolean },
  ): string | null {
    const error = Slug.error(slug)
    if (error) return error
    if (options.checkReserved && TableSlug.RESERVED.includes(slug))
      return TableSlug.RESERVED_MESSAGE
    return null
  }
}
