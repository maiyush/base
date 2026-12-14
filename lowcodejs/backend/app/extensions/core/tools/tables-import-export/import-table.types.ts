import { type MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type {
  Merge,
  RowWriteDocument,
  TableModelPayload,
  ValueOf,
  ImportTablePayload,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import type { WithActor } from '#core/validator'
import type HTTPException from '#exceptions/http.exception'

import type { ExportedField, ExportedGroup } from './export-table.types'
export type ImportTableUseCasePayload = Merge<ImportTablePayload, WithActor>

export type ImportedTableSummary = {
  tableId: string
  slug: string
  name: string
}

export type ImportTableResult = {
  /** First imported table id (compat with v1 single-table consumers). */
  tableId: string
  /** First imported table slug (compat). */
  slug: string
  importedFields: number
  importedRows: number
  /** Detailed list of every imported table. */
  tables: ImportedTableSummary[]
  importedMenus: number
}

export type ImportTableResponse = Either<HTTPException, ImportTableResult>

/**
 * The package **as it arrives**, and not as the export produces it: the same keys with
 * the types loosened, because the file may come from another version, from another
 * installation or edited by hand. The inspection phase is what checks it.
 *
 * They live here, and not in the use-case, because that phase is another service.
 */
export type PackagedStructure = {
  name: string
  slug: string
  description: string | null
  style: TableModelPayload['style']
  fields: ExportedField[]
  groups: ExportedGroup[]
  fieldOrderList: string[]
  fieldOrderForm: string[]
  fieldOrderFilter: string[]
  fieldOrderDetail: string[]
  layoutFields: Record<string, string | null>
  /** Slug of the field that generates `sharedRowSlug`. Missing in an old package. */
  rowSlugFieldSlug?: string | null
  methods?: {
    onLoad: { code: string | null }
    beforeSave: { code: string | null }
    afterSave: { code: string | null }
  }
}

export type PackagedTable = {
  /** Identity of the table (also present in "data only" exports). */
  tableSlug?: string
  tableName?: string
  structure?: PackagedStructure
  data?: {
    totalRows: number
    rows: Array<Merge<RowWriteDocument, { _originalId?: string }>>
  }
}

export type PackagedMenu = {
  _originalId: string
  name: string
  slug: string
  type: ValueOf<typeof MENU_ITEM_TYPE>
  parent: string | null
  url: string | null
  html: string | null
  order: number
  isInitial: boolean
  tableSlug: string | null
  extension: { pkg: string; extensionId: string } | null
}

/** The package after normalization: only tables and menus, with the slug already resolved. */
/** The package that does not match the export shape: the path and the message of each value. */
export type ImportPackageRefusal = { readonly errors: Record<string, string> }

export type NormalizedPackage = {
  tables: PackagedTable[]
  menus: PackagedMenu[]
}
