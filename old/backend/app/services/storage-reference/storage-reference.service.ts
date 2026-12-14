import { TABLE_TYPE, RowValues } from '@lowcodejs/shared'
import type {
  EmbeddedSchema,
  QueryFilter,
  Schema,
  TableSchema,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { RowRepository } from '#repositories/row/row.repository'
import type { RowTable } from '#repositories/row/row.repository'
import { ModelCast } from '#repositories/shared/model-cast'
import { ObjectIds } from '#repositories/shared/object-id'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
/** The `ref` the schema-builder writes on a `FILE` field path. */
const STORAGE_REF = 'Storage'

/**
 * Who still points to a file.
 *
 * The `Storage` document keeps no back-reference: what points to it is the
 * **row**, in a `FILE` field, and the path of that field only exists in the table
 * `_schema`. Without asking that first, deleting a Storage left the row with an
 * id that no longer resolves — the attachment vanishes from the screen without any warning, and there is nowhere
 * to restore from, because the removal takes the binary along.
 */
@Service()
export default class StorageReferenceService {
  constructor(
    private readonly tables: TableRepository,
    private readonly rows: RowRepository,
    private readonly storages: StorageRepository,
    private readonly date: DateContract,
  ) {}

  /**
   * The `_schema` paths that keep a Storage id.
   *
   * The question is answered by `_schema` and not by the `Field` list because it is
   * `_schema` that describes the **stored document**: a field inside a
   * group becomes `EmbeddedSchema`, and its path is `grupo.campo` — which is
   * exactly what both row drivers know how to filter.
   */
  private storagePaths(schema: TableSchema, prefix = ''): string[] {
    const paths: string[] = []

    for (const [key, value] of Object.entries(schema)) {
      let path = key
      if (prefix.length > 0) path = `${prefix}.${key}`

      if (!RowValues.isList(value)) {
        if (value.ref === STORAGE_REF) paths.push(path)
        continue
      }

      const items: Array<Schema | EmbeddedSchema> = value
      for (const item of items) {
        if (item.type === 'Embedded') {
          paths.push(...this.storagePaths(item.schema, path))
          continue
        }
        if (item.ref === STORAGE_REF) paths.push(path)
      }
    }

    return paths
  }

  /**
   * `true` if some live row of the current plan still cites this file in a
   * `FILE` field, including inside a field group.
   */
  async isReferencedByRow(storageId: string): Promise<boolean> {
    // A field group has no collection of its own: its items are
    // subdocuments of the table that hosts it, and already come in through its paths.
    const tables = await this.tables.listOfType(TABLE_TYPE.TABLE, false)

    for (const table of tables) {
      const paths = this.storagePaths(table._schema ?? {})
      if (paths.length === 0) continue

      const count = await this.rows.countReferences(table, paths, storageId)

      if (count > 0) return true
    }

    return false
  }

  /** The file ids `value` holds at the dotted `parts` path, through lists and groups. */
  private idsAt(value: unknown, parts: string[]): string[] {
    // `[value].flat()` is the list itself, or the single value as a list of one.
    const items = [value].flat(Infinity)
    const [head, ...rest] = parts

    if (head === undefined) {
      return items.flatMap((item) => ObjectIds.idOfOrNull(item) ?? [])
    }
    return items.flatMap((item) =>
      this.idsAt(ModelCast.documentOf(item)[head], rest),
    )
  }

  /**
   * A row purge is about to delete the rows of `filter`: stamps as orphan the
   * files they cite. The object stays; `storages:prune` deletes it only when no
   * other row or table cites it (a row or table clone copies the file id).
   * Called before the delete: a delete that fails leaves a stamp the prune
   * clears, while one stamped after could be lost with the process.
   */
  async orphan(table: RowTable, filter: QueryFilter): Promise<void> {
    const paths = this.storagePaths(table._schema ?? {})
    if (paths.length === 0) return

    const rows = await this.rows.findPlain(table, { filter })
    const ids = new Set<string>()
    for (const row of rows) {
      for (const path of paths) {
        for (const id of this.idsAt(row, path.split('.'))) ids.add(id)
      }
    }

    await this.storages.markOrphaned([...ids], this.date.now())
  }
}
