import JSZip from 'jszip'

import { HTTPError } from '#/integrations/tanstack-query/http'
import type { TableImportCompleted } from '#/lib/import-progress'
import { isRecord, isUnknownList } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type { JsonValue } from '@lowcodejs/shared'

type ImportFileV1 = {
  header: {
    platform: string
    tableName?: string
    exportType?: string
    version?: string
    exportedBy?: string
    exportedAt?: string
  }
  structure?: {
    name?: string
    slug?: string
    fields?: Array<JsonValue>
    groups?: Array<{ fields?: Array<JsonValue> }>
  }
  data?: { totalRows: number }
}

type ImportFileV2 = {
  header: {
    platform: string
    tableName?: string
    version?: string
    exportType?: string
    tablesCount?: number
    menusCount?: number
    exportedBy?: string
    exportedAt?: string
  }
  tables: Array<{
    // Identity, also present in "data only" exports (without structure).
    tableSlug?: string
    tableName?: string
    structure?: {
      name: string
      slug: string
      fields?: Array<JsonValue>
      groups?: Array<JsonValue>
    }
    data?: { totalRows: number }
  }>
  menus: Array<{ slug: string; name: string }>
}

export type ImportFileContent = ImportFileV1 | ImportFileV2

/**
 * The `JSON.parse` of the chosen file: only what claims to be exported by the
 * platform passes. The rest of the shape `summarizeFile` reads tolerantly, and whatever
 * comes broken falls into the read `catch`.
 */
export function isImportFile(value: unknown): value is ImportFileContent {
  return (
    isRecord(value) &&
    isRecord(value.header) &&
    value.header.platform === 'lowcodejs'
  )
}

/**
 * The import body: the package, plus this screen's controls. `JsonValue` in
 * `fileContent` because it comes from a `JSON.parse`; the `ImportFileV1|V2` type
 * describes what the screen reads from it, not what travels.
 */
export type ImportTableBody = {
  /** Absent in the `.zip` import: the server reads the package from inside it. */
  fileContent?: ImportFileContent | null
  jobId?: string
  rename?: string
  mode?: string
  [option: string]: JsonValue
}

export const EXPORT_TYPE_LABEL: Record<string, () => string> = {
  full: m.import_export_type_full,
  structure: m.import_export_type_structure,
}

function isV2(file: ImportFileContent): file is ImportFileV2 {
  return isUnknownList(Reflect.get(file, 'tables'))
}

function countGroupFields(group: unknown): number {
  if (!isRecord(group)) return 0
  const fields = group.fields
  if (!isUnknownList(fields)) return 0
  return fields.length
}

/**
 * The previous version looked for `error.response.data.code`, the axios shape,
 * which this repository has not used since the port. No error has `response`,
 * so the function always returned `false` and the modal `hardError` never
 * turned on. `request()` rejects with `HTTPError`, which carries `code` at the root.
 */
export function isImportTableError(error: unknown): boolean {
  return HTTPError.hasCode(error, 'IMPORT_TABLE_ERROR')
}

/**
 * What went in, in the toast and in the modal: "2 tabelas, 5 campos, 3 registros e 1
 * item de menu". Each count has its own message plural and the list
 * joins in the current language (`Intl.ListFormat`).
 */
export function importSummary(
  data: Pick<
    TableImportCompleted,
    'tables' | 'importedFields' | 'importedRows' | 'importedMenus'
  >,
): string {
  return new Intl.ListFormat(getLocale(), { type: 'conjunction' }).format([
    m.import_export_summary_tables({ count: data.tables.length }),
    m.import_export_summary_fields({ count: data.importedFields }),
    m.import_export_summary_rows({ count: data.importedRows }),
    m.import_export_summary_menus({ count: data.importedMenus }),
  ])
}

/** The package the export with files writes inside the `.zip`. */
const ARCHIVE_PACKAGE_ENTRY = 'pacote.json'

/**
 * The `pacote.json` inside the `.zip`, as text, or `null` without it. The rest
 * of the zip (attachments) only the server reads: the screen needs the package
 * for the summary and the renaming, like the `.json`.
 */
export async function readArchivePackage(file: File): Promise<string | null> {
  const zip = await JSZip.loadAsync(file)
  const entry = zip.file(ARCHIVE_PACKAGE_ENTRY)
  if (!entry) return null
  return entry.async('string')
}

export function summarizeFile(file: ImportFileContent): {
  tables: Array<{
    name: string
    slug: string
    slugMissing: boolean
    rows: number
  }>
  menus: Array<{ slug: string; name: string }>
  totalFields: number
} {
  if (isV2(file)) {
    const tables = file.tables.map((t) => {
      const slug = t.structure?.slug ?? t.tableSlug ?? ''
      return {
        name: t.structure?.name ?? t.tableName ?? m.common_not_provided(),
        slug,
        slugMissing: slug === '',
        rows: t.data?.totalRows ?? 0,
      }
    })
    const totalFields = file.tables.reduce((acc, t) => {
      const top = t.structure?.fields?.length ?? 0
      const grp = (t.structure?.groups ?? []).reduce(
        (a: number, g) => a + countGroupFields(g),
        0,
      )
      return acc + top + grp
    }, 0)
    return { tables, menus: file.menus ?? [], totalFields }
  }
  const legacy = file
  const struct = legacy.structure
  // Without `structure` or `data` there is nothing to import: the "not
  // provided" fallback counted a table that does not exist, and the file passed.
  if (!struct && !legacy.data) {
    return { tables: [], menus: [], totalFields: 0 }
  }
  const top = struct?.fields?.length ?? 0
  const grp = (struct?.groups ?? []).reduce(
    (a, g) => a + (g.fields?.length ?? 0),
    0,
  )
  return {
    tables: [
      {
        name:
          struct?.name ?? legacy.header.tableName ?? m.common_not_provided(),
        slug: struct?.slug ?? '',
        slugMissing: !struct?.slug,
        rows: legacy.data?.totalRows ?? 0,
      },
    ],
    menus: [],
    totalFields: top + grp,
  }
}
