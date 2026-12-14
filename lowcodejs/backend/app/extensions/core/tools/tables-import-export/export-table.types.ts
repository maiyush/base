import {
  type RELATIONSHIP_ON_DELETE,
  type RelationshipSide,
} from '@lowcodejs/shared'
import type {
  Field,
  FieldPermissions,
  FieldValidationSetting,
  Merge,
  RowWriteDocument,
  ValueOf,
  ExportTablePayload,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import type { WithActor } from '#core/validator'
import type HTTPException from '#exceptions/http.exception'
export type ExportTableUseCasePayload = Merge<
  ExportTablePayload,
  WithActor & {
    /**
     * The whole plane is exported (workspace export, clone): the system picked the
     * slugs, so a hidden table refuses the package with 403 instead of being named.
     */
    readonly planeExport?: boolean
  }
>

export type ExportedField = {
  name: string
  slug: string
  type: Field['type']
  required: boolean
  multiple: boolean
  format: Field['format']
  validations?: FieldValidationSetting[]
  showInFilter: boolean
  showInParentList?: boolean
  visibleInParentList?: boolean
  permissions?: FieldPermissions | null
  widthInForm: number | null
  widthInList: number | null
  widthInDetail: number | null
  defaultValue: string | string[] | null
  locked?: boolean
  relationship: {
    tableSlug: string
    fieldSlug: string
    order: 'asc' | 'desc'
    /**
     * Id of the `RelationshipDefinition` at the source. At the target it points to
     * nothing: it only joins the two fields of the same definition, which the import binds to
     * a new definition. Missing in an old package.
     */
    relationshipId?: string | null
    side?: RelationshipSide | null
    onDelete?: ValueOf<typeof RELATIONSHIP_ON_DELETE>
    visible?: boolean
  } | null
  dropdown: Array<{ id: string; label: string; color?: string | null }>
  category: Field['category']
  group: { slug: string } | null
}

export type ExportedGroup = {
  slug: string
  name: string
  fields: ExportedField[]
}

export type ExportedStructure = {
  name: string
  slug: string
  description: string | null
  style: string
  fields: ExportedField[]
  groups: ExportedGroup[]
  fieldOrderList: string[]
  fieldOrderForm: string[]
  fieldOrderFilter: string[]
  fieldOrderDetail: string[]
  layoutFields: Record<string, string | null>
  /** Slug of the field that generates `sharedRowSlug`. A slug, and not an id: the package crosses installations. */
  rowSlugFieldSlug?: string | null
  methods: {
    onLoad: { code: string | null }
    beforeSave: { code: string | null }
    afterSave: { code: string | null }
  }
}

export type ExportedRow = Merge<
  RowWriteDocument,
  {
    _originalId: string
    /** Original ID of the user who created the row (native CREATOR field). */
    _originalCreator?: string
  }
>

export type ExportedTable = {
  /**
   * Identity of the table. Always present: it is what lets the "data only"
   * import match the existing table at the target (in the structure/full
   * export the slug also comes in `structure.slug`).
   */
  tableSlug?: string
  tableName?: string
  structure?: ExportedStructure
  data?: {
    totalRows: number
    rows: ExportedRow[]
  }
}

export type ExportedMenu = {
  _originalId: string
  name: string
  slug: string
  type: string
  parent: string | null
  url: string | null
  html: string | null
  order: number
  isInitial: boolean
  tableSlug: string | null
  extension: { pkg: string; extensionId: string } | null
}

export type ExportHeader = {
  version: string
  platform: string
  tableName: string
  tableSlug: string
  exportedBy: string
  exportedAt: string
  exportType: 'structure' | 'data' | 'full'
  tablesCount: number
  menusCount: number
}

export type ExportResult = {
  header: ExportHeader
  tables: ExportedTable[]
  menus: ExportedMenu[]
}

export type ExportTableResponse = Either<HTTPException, ExportResult>

/**
 * A file attached (FILE field) to an exported row. The JSON package does not carry
 * the field value (the import writes the raw row, and a storage id from the source
 * does not exist at the target); the link travels in the zip's `arquivos.json`.
 */
export type ExportFileRef = {
  tableSlug: string
  /** The row's original `_id`, the same `_originalId` as the package. */
  rowId: string
  /** `_id` of the group item, or its position when the item has no id. */
  groupItem?: string
  fieldSlug: string
  storageId: string
}
