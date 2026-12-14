import { TABLE_STYLE, TABLE_TYPE } from '../../enums/table.js'
import type {
  GoogleDriveFields,
  LayoutFields,
  TableMember,
  TableMethod,
  TablePermissions,
  TableSchema,
} from '../../records/table.js'
import { z } from '../../validator.js'
import { AdministratorUserShowResponse } from '../administrator/users.response.js'
import { DocumentResponse } from '../envelope.js'
import { WorkspaceFieldShowResponse } from './fields.response.js'
import { WorkspaceFileShowResponse } from './files.response.js'

/** A FIELD_GROUP of the table: its own fields and its own schema. */
export const WorkspaceTableGroupResponse = z.object({
  _id: z.string().optional(),
  slug: z.string(),
  name: z.string(),
  fields: z.array(WorkspaceFieldShowResponse),
  _schema: z.custom<TableSchema>(),
})
export type WorkspaceTableGroupResponse = z.infer<
  typeof WorkspaceTableGroupResponse
>

/** A table, with fields, owner and logo populated. */
export const WorkspaceTableShowResponse = DocumentResponse.extend({
  _schema: z.custom<TableSchema>(),
  name: z.string(),
  description: z.string().nullable(),
  logo: WorkspaceFileShowResponse.nullable(),
  slug: z.string(),
  fields: z.array(WorkspaceFieldShowResponse),
  type: z.enum(TABLE_TYPE),
  style: z.enum(TABLE_STYLE),
  owner: AdministratorUserShowResponse,
  /** Each action points to a binding; `null` only in documents not backfilled yet. */
  permissions: z.custom<TablePermissions>().nullable(),
  /** The table guests and their roles. */
  members: z.array(z.custom<TableMember>()),
  fieldOrderList: z.array(z.string()),
  fieldOrderForm: z.array(z.string()),
  fieldOrderFilter: z.array(z.string()),
  fieldOrderDetail: z.array(z.string()),
  methods: z.custom<TableMethod>(),
  groups: z.array(WorkspaceTableGroupResponse),
  order: z
    .object({ field: z.string(), direction: z.enum(['asc', 'desc']) })
    .nullable(),
  layoutFields: z.custom<LayoutFields>(),
  /** Absent on a table saved before the Drive integration. */
  googleDriveFields: z.custom<GoogleDriveFields>().optional(),
  rowSlugFieldId: z.string().nullable(),
})
export type WorkspaceTableShowResponse = z.infer<
  typeof WorkspaceTableShowResponse
>

/** What `POST /tables/schema-import` returns: the tables created and the refusals. */
export const WorkspaceTableSchemaImportResponse = z.object({
  created: z.array(
    z.object({ slug: z.string(), name: z.string(), fieldCount: z.number() }),
  ),
  errors: z.array(z.object({ name: z.string(), message: z.string() })),
})
export type WorkspaceTableSchemaImportResponse = z.infer<
  typeof WorkspaceTableSchemaImportResponse
>
