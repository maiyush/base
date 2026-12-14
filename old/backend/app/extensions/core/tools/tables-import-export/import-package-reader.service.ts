import {
  Slug,
  FIELD_TYPE,
  FIELD_GROUP_NATIVE_LIST,
  FIELD_NATIVE_LIST,
  RowValues,
  left,
  right,
  TablesImportExportLegacyTablePackageValidator,
  TablesImportExportTablePackageValidator,
} from '@lowcodejs/shared'
import type { Either, JsonObject, RowWriteDocument } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { z } from '#core/validator'
import type { ExportedField } from '#extensions/core/tools/tables-import-export/export-table.types'
import type {
  ImportPackageRefusal,
  NormalizedPackage,
} from '#extensions/core/tools/tables-import-export/import-table.types'
import SlugService from '#services/slug/slug.service'
import TypeGuardService from '#services/type-guard/type-guard.service'

/** A line of `arquivos.json`, after checking. */
export type ArchiveManifestFile = {
  tableSlug: string
  rowId: string
  groupItem: string | null
  fieldSlug: string
  path: string
  originalName: string
}

/**
 * The read of the import package before any write: the raw JSON
 * becomes tables and menus, and the legacy slugs are normalized with all the
 * references. A shape that does not match comes back as a fact (`ImportPackageRefusal`);
 * the HTTP refusal stays in the use-case, where OpenAPI reads it. It came out of the import use-case (9.4).
 */
@Service()
export default class ImportPackageReaderService {
  constructor(
    private readonly typeGuard: TypeGuardService,
    private readonly slugService: SlugService,
  ) {}

  /**
   * Converts an external (shapeless) JSON value into a typed Record. The
   * type-guard really narrows the type, so the accesses to the
   * imported package do not need `as`.
   */
  toRecord(value: unknown): JsonObject {
    if (this.typeGuard.isRecord(value)) return value
    return {}
  }

  /** `JSON.parse` of an archive entry; `null` when it is not valid JSON or not an object. */
  parseJsonRecord(text: string, source: string): JsonObject | null {
    try {
      const parsed: unknown = JSON.parse(text)
      if (!this.typeGuard.isPlainObject(parsed)) return null
      return parsed
    } catch (error) {
      logger.warn(
        { err: error, source },
        '[tools > import-table][archive-json]',
      )
      return null
    }
  }

  // ── Attachments of the export zip ─────────────────────────
  //
  // The `arquivos.json` manifest and the package rows come from the user: they
  // are read here, at the boundary, and the import service only sees what
  // survived the check.

  /** The manifest entries that carry all the relink needs; the rest is left out. */
  manifestFiles(manifest: JsonObject | null): ArchiveManifestFile[] {
    if (!manifest || !Array.isArray(manifest.files)) return []
    return manifest.files.flatMap((entry: unknown): ArchiveManifestFile[] => {
      if (!this.typeGuard.isPlainObject(entry)) return []
      const { tableSlug, rowId, groupItem, fieldSlug, path, originalName } =
        entry
      if (
        typeof tableSlug !== 'string' ||
        typeof rowId !== 'string' ||
        typeof fieldSlug !== 'string' ||
        typeof path !== 'string' ||
        typeof originalName !== 'string'
      )
        return []
      let item: string | null = null
      if (typeof groupItem === 'string') item = groupItem
      return [
        { tableSlug, rowId, groupItem: item, fieldSlug, path, originalName },
      ]
    })
  }

  /** Package `tableSlug` -> row `_originalId` -> the row, to relink without scanning the package per attachment. */
  rowsBySlug(fileContent: JsonObject): Map<string, Map<string, JsonObject>> {
    const bySlug = new Map<string, Map<string, JsonObject>>()
    if (!Array.isArray(fileContent.tables)) return bySlug
    for (const table of fileContent.tables) {
      if (!this.typeGuard.isPlainObject(table)) continue
      const slug = this.archiveTableSlug(table)
      if (!slug || !this.typeGuard.isPlainObject(table.data)) continue
      if (!Array.isArray(table.data.rows)) continue
      const rows = new Map<string, JsonObject>()
      for (const row of table.data.rows) {
        if (
          !this.typeGuard.isPlainObject(row) ||
          typeof row._originalId !== 'string'
        )
          continue
        rows.set(row._originalId, row)
      }
      bySlug.set(slug, rows)
    }
    return bySlug
  }

  /**
   * The row, or its group item, that receives the attachment. The item is found
   * by `_originalId`; the export falls back to position only when the item has
   * no id, and a position without the group slug is ambiguous, so that
   * attachment is left out.
   */
  attachmentOwner(
    rows: Map<string, Map<string, JsonObject>>,
    file: ArchiveManifestFile,
  ): JsonObject | null {
    const row = rows.get(file.tableSlug)?.get(file.rowId)
    if (!row) return null
    if (file.groupItem === null) return row
    for (const value of Object.values(row)) {
      if (!Array.isArray(value)) continue
      for (const item of value) {
        if (
          this.typeGuard.isPlainObject(item) &&
          item._originalId === file.groupItem
        )
          return item
      }
    }
    return null
  }

  /** Appends a storage id to the FILE field of the row, keeping the ids already there. */
  attachStorage(owner: JsonObject, fieldSlug: string, storageId: string): void {
    const current = owner[fieldSlug]
    let ids: string[] = []
    if (Array.isArray(current))
      ids = current.filter((id): id is string => typeof id === 'string')
    owner[fieldSlug] = [...ids, storageId]
  }

  /** The slug the export used in the manifest: the structure's, or the `tableSlug` of the "data only" package. */
  private archiveTableSlug(table: JsonObject): string | null {
    if (
      this.typeGuard.isPlainObject(table.structure) &&
      typeof table.structure.slug === 'string'
    )
      return table.structure.slug
    if (typeof table.tableSlug === 'string') return table.tableSlug
    return null
  }

  // ── Slug normalization (legacy packages) ──────────────────
  //
  // Old instances may have field slugs that do not match the current strict
  // pattern (e.g.: "arquivo(s)", uppercase, accents). Instead of rejecting
  // the import, we normalize those slugs here and rewrite all the
  // references, preserving uniqueness within each scope.

  /**
   * Rewrites `oldSlug` to `newSlug` in a set of fields in the same scope.
   * Already valid slugs are preserved (they map to themselves) and reserved
   * first, so that normalizing the invalid ones never collides with them.
   */
  private buildScopeRewrite(
    entries: Array<{ slug: string; name: string }>,
    reserved: string[],
    out: Map<string, string>,
  ): void {
    const used = new Set<string>(reserved)

    // Step 1: preserves and reserves all already valid slugs.
    for (const e of entries) {
      if (out.has(e.slug)) continue
      if (!this.slugService.getError(e.slug)) {
        used.add(e.slug)
        out.set(e.slug, e.slug)
      }
    }

    // Step 2: normalizes the invalid ones ensuring uniqueness in the scope.
    for (const e of entries) {
      if (out.has(e.slug)) continue
      let base =
        this.slugService.normalize(e.slug) ||
        this.slugService.normalize(e.name) ||
        'campo'
      if (base.length < Slug.MIN_LENGTH) base = 'campo'
      let candidate = base
      let i = 2
      while (used.has(candidate)) candidate = `${base}-${i++}`
      used.add(candidate)
      out.set(e.slug, candidate)
    }
  }

  normalizeStructureSlugs(pkg: NormalizedPackage): void {
    const nativeSlugs = FIELD_NATIVE_LIST.map((f) => f.slug)
    const groupNativeSlugs = FIELD_GROUP_NATIVE_LIST.map((f) => f.slug)

    // originalTableSlug -> rewrite maps (to resolve relationships and rows)
    const perTable = new Map<
      string,
      {
        fieldRewrite: Map<string, string> // top-level fields + group markers
        groupFieldRewrites: Map<string, Map<string, string>> // newGroupSlug -> (oldSub -> newSub)
      }
    >()

    // Step A: rewrites the slugs inside each structure.
    for (const t of pkg.tables) {
      const s = t.structure
      if (!s) continue

      const fieldRewrite = new Map<string, string>()
      const groupFieldRewrites = new Map<string, Map<string, string>>()

      // Table-level namespace: top-level fields + group slugs.
      this.buildScopeRewrite(
        [
          ...(s.fields || []).map((f) => ({ slug: f.slug, name: f.name })),
          ...(s.groups || []).map((g) => ({ slug: g.slug, name: g.name })),
        ],
        nativeSlugs,
        fieldRewrite,
      )

      for (const f of s.fields || [])
        f.slug = fieldRewrite.get(f.slug) ?? f.slug

      for (const g of s.groups || []) {
        const newGroupSlug = fieldRewrite.get(g.slug) ?? g.slug
        const subRewrite = new Map<string, string>()
        this.buildScopeRewrite(
          (g.fields || []).map((f) => ({ slug: f.slug, name: f.name })),
          groupNativeSlugs,
          subRewrite,
        )
        for (const f of g.fields || []) {
          f.slug = subRewrite.get(f.slug) ?? f.slug
          f.group = { slug: newGroupSlug }
        }
        g.slug = newGroupSlug
        groupFieldRewrites.set(newGroupSlug, subRewrite)
      }

      const remapOrder = (slugs: string[] | undefined): string[] =>
        (slugs || []).map((x) => fieldRewrite.get(x) ?? x)
      s.fieldOrderList = remapOrder(s.fieldOrderList)
      s.fieldOrderForm = remapOrder(s.fieldOrderForm)
      s.fieldOrderFilter = remapOrder(s.fieldOrderFilter)
      s.fieldOrderDetail = remapOrder(s.fieldOrderDetail)

      if (s.layoutFields) {
        for (const key of Object.keys(s.layoutFields)) {
          const v = s.layoutFields[key]
          if (v) s.layoutFields[key] = fieldRewrite.get(v) ?? v
        }
      }

      perTable.set(s.slug, { fieldRewrite, groupFieldRewrites })
    }

    // Step B: rewrites cross references (relationships) and row keys.
    for (const t of pkg.tables) {
      const s = t.structure
      if (!s) continue
      const self = perTable.get(s.slug)
      if (!self) continue

      const rewriteRel = (f: ExportedField): void => {
        if (f.type !== FIELD_TYPE.RELATIONSHIP || !f.relationship) return
        const target = perTable.get(f.relationship.tableSlug)
        if (!target) return // table outside the package: resolves against the original DB
        f.relationship.fieldSlug =
          target.fieldRewrite.get(f.relationship.fieldSlug) ??
          f.relationship.fieldSlug
      }
      for (const f of s.fields || []) rewriteRel(f)
      for (const g of s.groups || [])
        for (const f of g.fields || []) rewriteRel(f)

      for (const row of t.data?.rows || []) this.rewriteRowKeys(row, self)
    }
  }

  private rewriteRowKeys(
    row: RowWriteDocument,
    info: {
      fieldRewrite: Map<string, string>
      groupFieldRewrites: Map<string, Map<string, string>>
    },
  ): void {
    const renameKeys = (
      target: RowWriteDocument,
      rewrite: Map<string, string>,
    ): void => {
      for (const [oldKey, newKey] of rewrite) {
        if (oldKey === newKey) continue
        const value = target[oldKey]
        if (Object.prototype.hasOwnProperty.call(target, oldKey)) {
          if (value !== undefined) target[newKey] = value
          delete target[oldKey]
        }
      }
    }

    // Top-level (also renames the group key via the group marker).
    renameKeys(row, info.fieldRewrite)

    // Subrows of each field group.
    for (const [groupSlug, subRewrite] of info.groupFieldRewrites) {
      const sub = row[groupSlug]
      if (!Array.isArray(sub)) continue
      for (const subRow of sub) {
        if (RowValues.isGroupItem(subRow)) renameKeys(subRow, subRewrite)
      }
    }
  }

  /**
   * The package's tables and menus, in the shape the export stores
   * (`TablesImportExportTablePackageValidator`, or the old single-table one). A package without
   * `tables` nor `structure` is empty; whatever does not match the shape comes back `left`,
   * with the path of each refused value.
   */
  normalizePackage(
    content: JsonObject,
  ): Either<ImportPackageRefusal, NormalizedPackage> {
    if (Array.isArray(content.tables)) {
      const pkg = TablesImportExportTablePackageValidator.safeParse(content)
      if (!pkg.success) return left(this.refusal(pkg.error))
      return right({ tables: pkg.data.tables, menus: pkg.data.menus ?? [] })
    }
    if (content.structure === undefined) return right({ tables: [], menus: [] })
    const legacy =
      TablesImportExportLegacyTablePackageValidator.safeParse(content)
    if (!legacy.success) return left(this.refusal(legacy.error))
    return right({
      tables: [{ structure: legacy.data.structure, data: legacy.data.data }],
      menus: [],
    })
  }

  /** The refused paths (the first 20), each with its message. */
  private refusal(invalid: z.ZodError): ImportPackageRefusal {
    const errors: Record<string, string> = {}
    for (const issue of invalid.issues.slice(0, 20))
      errors[issue.path.join('.')] = issue.message
    return { errors }
  }
}
