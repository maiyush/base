import { WorkspaceFileShowResponse } from './files.response.js'
import type { FIELD_TYPE } from '../../enums/field-type.js'
import { ROW_STATUS } from '../../enums/row.js'
import type { Merge } from '../../merge.js'
import type { ValueOf } from '../../records/common.js'
import type { EvaluationSummary, ReactionSummary } from '../../records/row.js'
import { z } from '../../validator.js'
import { AdministratorUserGroupShowResponse } from '../administrator/user-groups.response.js'
import { AdministratorUserShowResponse } from '../administrator/users.response.js'

/**
 * The native fields of a row. `creator`/`updater` always come populated.
 * `trashed` is an optimistic UI flag; the source of truth is `trashedAt`.
 */
export const WorkspaceRowNativeResponse = z.object({
  _id: z.string(),
  status: z.enum(ROW_STATUS).optional(),
  creator: AdministratorUserShowResponse,
  updater: AdministratorUserShowResponse.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable(),
  trashedAt: z.string().nullable(),
  trashed: z.boolean().optional(),
  draftAt: z.string().nullable().optional(),
  sharedRowSlug: z.string().nullable().optional(),
})
export type WorkspaceRowNativeResponse = z.infer<
  typeof WorkspaceRowNativeResponse
>

/**
 * The value of one dynamic field that holds no row: FILE comes populated, USER
 * and USER_GROUP as refs, REACTION/EVALUATION as summaries computed by the backend.
 */
export const WorkspaceRowLeafValueResponse = z.union([
  z.string(),
  z.null(),
  z.array(z.string()),
  z.array(WorkspaceFileShowResponse),
  z.array(AdministratorUserShowResponse),
  z.array(AdministratorUserGroupShowResponse),
  // The summaries are records of their own; the check only tells them apart
  // from any other object, so a stray value does not pass as one.
  z.custom<ReactionSummary>(
    (value) =>
      typeof value === 'object' && value !== null && '_likeCount' in value,
  ),
  z.custom<EvaluationSummary>(
    (value) =>
      typeof value === 'object' && value !== null && '_average' in value,
  ),
])

/** The value of one dynamic field: a leaf, or the rows of RELATIONSHIP/FIELD_GROUP. */
export type WorkspaceRowResultValueResponse =
  | z.infer<typeof WorkspaceRowLeafValueResponse>
  | Array<WorkspaceRowShowResponse>

/**
 * A row: typed natives plus the dynamic index, keyed by field slug.
 *
 * The one response whose type is composed by hand from the inferred pieces:
 * the index holds rows (RELATIONSHIP, FIELD_GROUP), and TypeScript cannot infer
 * a schema that reaches itself through `catchall` (zod.dev/api#recursive-objects).
 * The index also admits the native values, because named properties must fit it.
 */
export type WorkspaceRowShowResponse = Merge<
  WorkspaceRowNativeResponse,
  {
    [slug: string]:
      | WorkspaceRowResultValueResponse
      | WorkspaceRowNativeResponse[keyof WorkspaceRowNativeResponse]
  }
>
export const WorkspaceRowShowResponse: z.ZodType<WorkspaceRowShowResponse> =
  WorkspaceRowNativeResponse.catchall(
    z.union([
      WorkspaceRowLeafValueResponse,
      z.array(z.lazy(() => WorkspaceRowShowResponse)),
    ]),
  )

/** What `row[slug]` returns: a dynamic value or a native one. */
export type WorkspaceRowFieldValueResponse =
  | WorkspaceRowResultValueResponse
  | WorkspaceRowNativeResponse[keyof WorkspaceRowNativeResponse]

/** An item inside a field value: the element of its arrays. */
export type WorkspaceRowFieldItemResponse =
  | string
  | WorkspaceFileShowResponse
  | AdministratorUserShowResponse
  | AdministratorUserGroupShowResponse
  | WorkspaceRowShowResponse

/**
 * Field type -> value in the response. CREATOR and STATUS allow `null` because
 * the API returns them that way (deleted creator, row without status): the map
 * describes what arrives. The frontend reader (`row-read.ts`) has one entry per key.
 */
export type WorkspaceRowFieldValueMapResponse = {
  [FIELD_TYPE.TEXT_SHORT]: string | null
  [FIELD_TYPE.TEXT_LONG]: string | null
  [FIELD_TYPE.HTML_CONTENT]: string | null
  [FIELD_TYPE.DATE]: string | null
  [FIELD_TYPE.DROPDOWN]: Array<string>
  [FIELD_TYPE.CATEGORY]: Array<string>
  [FIELD_TYPE.FILE]: Array<WorkspaceFileShowResponse>
  [FIELD_TYPE.USER]: Array<AdministratorUserShowResponse>
  [FIELD_TYPE.USER_GROUP]: Array<AdministratorUserGroupShowResponse>
  [FIELD_TYPE.RELATIONSHIP]: Array<WorkspaceRowShowResponse>
  [FIELD_TYPE.FIELD_GROUP]: Array<WorkspaceRowShowResponse>
  [FIELD_TYPE.REACTION]: ReactionSummary
  [FIELD_TYPE.EVALUATION]: EvaluationSummary
  [FIELD_TYPE.CREATOR]: AdministratorUserShowResponse | null
  [FIELD_TYPE.UPDATER]: AdministratorUserShowResponse | null
  [FIELD_TYPE.IDENTIFIER]: string
  [FIELD_TYPE.CREATED_AT]: string | null
  [FIELD_TYPE.UPDATED_AT]: string | null
  [FIELD_TYPE.TRASHED_AT]: string | null
  [FIELD_TYPE.STATUS]: ValueOf<typeof ROW_STATUS> | null
}
