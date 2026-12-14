import { createHash } from 'node:crypto'

/**
 * The Postgres identifier that fits the database limit. It lives in `core/`
 * because two layers compute it and neither may import the other: the schema
 * name of an environment (`domain/workspace`) and the driver's table, column and
 * constraint names (`repositories/`).
 */
export class PgIdentifier {
  /**
   * Postgres truncates an identifier at 63 bytes **silently** — two long
   * names that differ only at the end become the same object. A table slug goes up to 80,
   * and a group's child table is `<table>__<group>`.
   */
  static readonly MAX = 63

  /**
   * The name as the database keeps it: the name itself, or, if it overflows, its start
   * with a hash suffix of the whole name — deterministic: the same slug always
   * resolves to the same identifier.
   */
  static fit(name: string): string {
    if (Buffer.byteLength(name) <= PgIdentifier.MAX) return name
    const hash = createHash('sha1').update(name).digest('hex').slice(0, 12)
    return `${name.slice(0, PgIdentifier.MAX - hash.length - 1)}_${hash}`
  }
}
