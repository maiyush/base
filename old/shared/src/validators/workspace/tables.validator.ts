import { FIELD_FORMAT } from '../../enums/field-format.js'
import { FIELD_TYPE } from '../../enums/field-type.js'
import { SORT_DIRECTION } from '../../enums/sort-direction.js'
import { SORT_DIRECTIONS } from '../../enums/sort-direction.js'
import {
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TABLE_STYLE,
} from '../../enums/table.js'
import type { Merge } from '../../merge.js'
import { ValidatorRules } from '../../validator.js'
import {
  enumOf,
  objectId,
  optionalText,
  partialFields,
  permissionBinding,
  requiredText,
  slugParams,
  withDefault,
  z,
  optionalField,
} from '../../validator.js'

/**
 * The table input contract the screen and the API share: the same schema
 * on both sides (_standards/architecture.md §10). Listing, trash,
 * schema import and bulk operations only the API validates: they
 * follow below, in this same file.
 *
 * The `slug` is not built here: normalizing a slug is a business rule -- it
 * belongs to the use-case, with `SlugService`.
 */

/** A table name: the same format on create and update. */
export function tableName() {
  return requiredText(40).regex(
    /^[a-zA-ZáàâãéèêíïóôõöúçÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ0-9\s\-_]+$/,
  )
}

/** Map of the 10 actions -> binding. All optional. */
function tablePermissions() {
  return z.object({
    [TABLE_PERMISSION.VIEW_TABLE]: permissionBinding().optional(),
    [TABLE_PERMISSION.UPDATE_TABLE]: permissionBinding().optional(),
    [TABLE_PERMISSION.CREATE_FIELD]: permissionBinding().optional(),
    [TABLE_PERMISSION.UPDATE_FIELD]: permissionBinding().optional(),
    [TABLE_PERMISSION.REMOVE_FIELD]: permissionBinding().optional(),
    [TABLE_PERMISSION.VIEW_FIELD]: permissionBinding().optional(),
    [TABLE_PERMISSION.CREATE_ROW]: permissionBinding().optional(),
    [TABLE_PERMISSION.UPDATE_ROW]: permissionBinding().optional(),
    [TABLE_PERMISSION.REMOVE_ROW]: permissionBinding().optional(),
    [TABLE_PERMISSION.VIEW_ROW]: permissionBinding().optional(),
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: permissionBinding().optional(),
    [TABLE_PERMISSION.IMPORT_ROW_CSV]: permissionBinding().optional(),
  })
}

function groupConfiguration() {
  return z.object({
    slug: z.string().trim().max(255),
    name: z.string().trim().max(255),
    fields: withDefault(z.array(z.unknown()), []),
    _schema: withDefault(z.unknown(), {}),
  })
}

function tableStyle() {
  return withDefault(z.enum(TABLE_STYLE), TABLE_STYLE.LIST)
}

/** The table field that feeds each role of a layout (kanban, calendar). */
function layoutField() {
  return withDefault(z.string().max(255), null)
}

function tableLayoutFields() {
  return z.object({
    title: layoutField(),
    description: layoutField(),
    cover: layoutField(),
    category: layoutField(),
    startDate: layoutField(),
    endDate: layoutField(),
    color: layoutField(),
    participants: layoutField(),
    reminder: layoutField(),
  })
}

/** The table field that receives each Drive metadata (`GoogleDriveFields`). */
function tableGoogleDriveFields() {
  return z.object({
    name: layoutField(),
    mimeType: layoutField(),
    owner: layoutField(),
    modifiedTime: layoutField(),
    link: layoutField(),
    thumbnail: layoutField(),
  })
}

/**
 * The table's three code hooks. The 100 thousand character ceiling is per
 * method: an absurd body becomes a 422 pointing to the field, instead of going through and
 * blowing up on the write.
 */
function methodCode() {
  return z.object({
    code: z.string().trim().max(100_000).nullable(),
  })
}

function tableMethod() {
  return z.object({
    beforeSave: methodCode(),
    afterSave: methodCode(),
    onLoad: methodCode(),
  })
}

export function tableCreateBody() {
  return {
    name: tableName(),
    slug: optionalField(requiredText()),
    logo: optionalText(2048),
    style: tableStyle(),
  }
}

function fieldOrder() {
  return z.array(z.string().trim().max(255))
}

/**
 * The fields the edit accepts omitting, and never `null`. Without the create's
 * default: on update, an omitted key is "do not touch". With the default, a PUT
 * with only the name wrote LIST style, empty orders, a null `order` and empty
 * `members`.
 */
function tableUpdateFields() {
  return {
    slug: requiredText(),
    style: z.enum(TABLE_STYLE),
    fieldOrderList: fieldOrder(),
    fieldOrderForm: fieldOrder(),
    fieldOrderFilter: fieldOrder(),
    fieldOrderDetail: fieldOrder(),
    layoutFields: tableLayoutFields(),
    googleDriveFields: tableGoogleDriveFields(),
    groups: z.array(groupConfiguration()),
    // Permissions (Group|Public|Nobody per action) + guests + owner change.
    permissions: tablePermissions(),
    members: z.array(
      z.object({
        user: objectId(),
        profile: z.enum(TABLE_PROFILE),
      }),
    ),
    owner: objectId(),
  }
}

export function tableUpdateBody() {
  return {
    ...partialFields(tableUpdateFields()),
    name: tableName(),
    description: z.string().trim().max(2048).nullable(),
    logo: z.string().trim().max(2048).nullable(),
    methods: tableMethod(),
    order: z
      .object({
        field: z.string().trim().max(255),
        direction: enumOf(SORT_DIRECTIONS),
      })
      .nullable()
      .optional(),
    rowSlugFieldId: optionalText(),
  }
}

export const WorkspaceTableCreateValidator = z.object(tableCreateBody())

export const WorkspaceTableUpdateValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(tableUpdateBody()),
})

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const TABLE_SORT_COLUMNS = [
  'name',
  'link',
  'created-at',
  'owner',
] as const

/**
 * Entry of the `table` entity. Single source: the generator derives from here the route's JSON
 * Schema, reading the controller's `validate()`.
 *
 * Create and edit are the same schema in the form: the schemas above.
 */

export type WorkspaceTableShowPayload = z.infer<
  typeof WorkspaceTableShowValidator
>
export type WorkspaceTableDeletePayload = z.infer<
  typeof WorkspaceTableShowValidator
>
export type WorkspaceTableArchivePayload = z.infer<
  typeof WorkspaceTableShowValidator
>
export type WorkspaceTableUnarchivePayload = z.infer<
  typeof WorkspaceTableShowValidator
>

/** The schema pieces of workspace/tables: Zod factories its validators share. */
export class WorkspaceTablesSchemas {
  /**
   * A list that arrives in the query as CSV (`a,b,c`), or repeated, validated item
   * by item: the CSV is split first and the array schema validates the result. An
   * empty CSV becomes absence.
   */
  private static readonly csvList = (item: z.ZodString) => {
    return z
      .union([
        z.array(item),
        z
          .string()
          .max(4096)
          .transform((value) =>
            value
              .split(',')
              .map((token) => token.trim())
              .filter(Boolean),
          ),
      ])
      .pipe(z.array(item))
      .transform((list) => {
        if (list.length === 0) return undefined
        return list
      })
      .optional()
  }

  /**
   * `_ids=a,b,c`: only these tables, for the picker to resolve what is already
   * chosen and is outside the loaded page. The use-case **intersects** with what
   * the actor can see -- the filter never widens the cut.
   */
  private static readonly idsFilter = () => {
    return WorkspaceTablesSchemas.csvList(objectId())
  }

  /** Search and sorting common to list and export. */
  private static readonly tableFilterFields = () => {
    return {
      search: ValidatorRules.search(),
      name: z.string().trim().max(255).optional(),
      _ids: WorkspaceTablesSchemas.idsFilter(),
      trashed: ValidatorRules.boolFlag(),
      ...ValidatorRules.sortFields(TABLE_SORT_COLUMNS),
    }
  }

  /** `?owner=a,b,c` filters by several owners at once. */
  private static readonly ownerFilter = () => {
    return WorkspaceTablesSchemas.csvList(z.string().trim().max(255))
  }

  static readonly tablePaginatedQuery = () => {
    return {
      ...WorkspaceTablesSchemas.tableFilterFields(),
      ...ValidatorRules.paginationFields(),
      owner: WorkspaceTablesSchemas.ownerFilter(),
    }
  }

  static readonly tableExportCsvQuery = () => {
    return {
      ...WorkspaceTablesSchemas.tableFilterFields(),
      owner: z.string().trim().max(255).optional(),
    }
  }

  // ── Bulk operations ────────────────────────────────────────────────
  static readonly bulkIdsBody = () => {
    return {
      ids: ValidatorRules.bulkIds(),
    }
  }

  /**
   * The format accepts the key (`DD_MM_YYYY`) or the value (`dd/MM/yyyy`).
   *
   * The translation goes first: the enum only sees the canonical value.
   */
  private static readonly fieldFormat = () => {
    return withDefault(
      z
        .string()
        .max(64)
        .transform((value) => FIELD_FORMAT_KEY_TO_VALUE[value] ?? value)
        .pipe(z.enum(FIELD_FORMAT)),
      null,
    )
  }

  private static readonly dropdownOption = () => {
    return z.object({
      label: requiredText(),
      color: optionalText(),
    })
  }

  private static readonly relationshipReference = () => {
    return z.object({
      table: requiredText(),
      field: requiredText(),
      order: z.enum(SORT_DIRECTION).default(SORT_DIRECTION.ASC),
    })
  }

  /**
   * A configuration `boolean` of the imported field, with the YAML default. `js-yaml`
   * (`FAILSAFE_SCHEMA`) hands every scalar over as text, so `"true"`/`"false"` count.
   */
  private static readonly importFlag = (fallback: boolean) => {
    return ValidatorRules.boolFlag().unwrap().default(fallback)
  }

  private static readonly schemaImportField = () => {
    return z.object({
      name: requiredText(60),
      type: z.enum(IMPORTABLE_FIELD_TYPES),
      required: WorkspaceTablesSchemas.importFlag(false),
      multiple: WorkspaceTablesSchemas.importFlag(false),
      format: WorkspaceTablesSchemas.fieldFormat(),
      showInList: WorkspaceTablesSchemas.importFlag(true),
      showInForm: WorkspaceTablesSchemas.importFlag(true),
      // Like the field created through the screen: it shows up in the filters bar.
      showInFilter: WorkspaceTablesSchemas.importFlag(true),
      showInDetail: WorkspaceTablesSchemas.importFlag(true),
      // Text in a simple field, a list in a `multiple` field: whoever decides which is
      // the field type, and that is why both forms are accepted here.
      defaultValue: z
        .union([z.string().max(2048), z.array(z.string().max(2048))])
        .nullable()
        .optional(),
      options: z.array(WorkspaceTablesSchemas.dropdownOption()).default([]),
      relationship: withDefault(
        WorkspaceTablesSchemas.relationshipReference(),
        null,
      ),
    })
  }

  static readonly schemaImportTable = () => {
    return z.object({
      name: requiredText(40),
      style: z.enum(TABLE_STYLE).optional(),
      fields: z
        .array(WorkspaceTablesSchemas.schemaImportField())
        .min(1)
        .max(100),
    })
  }

  static readonly schemaImportBody = () => {
    return {
      yaml: z
        .string()
        .trim()
        .min(1)
        .max(5 * 1024 * 1024),
    }
  }
}

export type WorkspaceTableUpdatePayload = Merge<
  z.infer<typeof WorkspaceTableUpdateValidator>['body'],
  { routeSlug: string }
>

// ── Read ───────────────────────────────────────────────────────────

export type WorkspaceTablePaginatePayload = z.infer<
  typeof WorkspaceTablePaginateValidator
>

export type WorkspaceTableExportCsvPayload = z.infer<
  typeof WorkspaceTableExportCsvValidator
>

export type WorkspaceTableBulkArchivePayload = z.infer<
  typeof WorkspaceTableBulkUnarchiveValidator
>
export type WorkspaceTableBulkUnarchivePayload = z.infer<
  typeof WorkspaceTableBulkUnarchiveValidator
>

// ── Schema import ──────────────────────────────────────────────

const FIELD_FORMAT_KEY_TO_VALUE: Record<string, string> = FIELD_FORMAT

/** The types the imported YAML may declare. It also feeds the error hint
 *  of `schema-import`, so the list is not rewritten in prose there. */
export const IMPORTABLE_FIELD_TYPES = [
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DATE,
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.FILE,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.RELATIONSHIP,
] as const

export const WorkspaceTableSchemaImportContentValidator = z.object({
  tables: z.array(WorkspaceTablesSchemas.schemaImportTable()).min(1).max(100),
})

type SchemaImportPayload = z.infer<
  typeof WorkspaceTableSchemaImportContentValidator
>
export type SchemaImportTable = SchemaImportPayload['tables'][number]
export type SchemaImportField = SchemaImportTable['fields'][number]

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceTableBulkUnarchiveValidator = z.object(
  WorkspaceTablesSchemas.bulkIdsBody(),
)

export const WorkspaceTableBulkArchiveValidator = z.object(
  WorkspaceTablesSchemas.bulkIdsBody(),
)

export const WorkspaceTableDeleteValidator = z.object(slugParams())

export const WorkspaceTableExportCsvValidator = z.object(
  WorkspaceTablesSchemas.tableExportCsvQuery(),
)

export const WorkspaceTablePaginateValidator = z.object(
  WorkspaceTablesSchemas.tablePaginatedQuery(),
)

export const WorkspaceTableUnarchiveValidator = z.object(slugParams())

export const WorkspaceTableSchemaImportValidator = z.object(
  WorkspaceTablesSchemas.schemaImportBody(),
)

export const WorkspaceTableArchiveValidator = z.object(slugParams())

export const WorkspaceTableShowValidator = z.object(slugParams())

export type WorkspaceTableCreatePayload = z.input<
  typeof WorkspaceTableCreateValidator
>

export type WorkspaceTableSchemaImportPayload = z.infer<
  typeof WorkspaceTableSchemaImportValidator
>

/**
 * The querystring as the client builds it: any key may be absent, and the
 * server fills the defaults.
 */
export type WorkspaceTablePaginateQuery = Partial<
  z.infer<typeof WorkspaceTablePaginateValidator>
>
