import { RELATIONSHIP_SIDE } from '../../enums/relationship.js'
import { REACTION_TYPE } from '../../enums/row.js'
import type { Merge } from '../../merge.js'
import {
  GOOGLE_DOCUMENT_KIND,
  GOOGLE_DRIVE_FILE_ID_PATTERN,
  GOOGLE_DRIVE_MAX_FILES,
} from '../../records/google-drive.js'
import type { RowRawFilters } from '../../records/row.js'
import {
  z,
  objectId,
  slugIdParams,
  slugParams,
  optionalText,
  requiredText,
  ValidatorRules,
} from '../../validator.js'

export type WorkspaceRowImportCsvTemplatePayload = z.infer<
  typeof WorkspaceRowPurgeValidator
>

/** The schema pieces of workspace/rows: Zod factories its validators share. */
export class WorkspaceRowsSchemas {
  /** `:slug` + `:jobId`: the CSV import followed by polling. */
  static readonly tableRowImportCsvStatusParams = () => {
    return {
      ...slugParams(),
      jobId: requiredText(64),
    }
  }

  static readonly tableRowShowBySlugParams = () => {
    return {
      ...slugParams(),
      rowSlug: z.string().trim().max(255),
    }
  }

  /**
   * `?_id=` or `?rowSlug=`: one of the two points to the record of the link preview.
   * Both empty is a use-case 400 -- Zod has no "one or the other".
   */
  static readonly tableRowPreviewQuery = () => {
    return {
      _id: objectId().optional(),
      rowSlug: z.string().trim().max(255).optional(),
    }
  }

  /** The FILE field of a row: the versions of its file. */
  static readonly tableRowFileParams = () => {
    return { ...slugIdParams(), fieldId: objectId() }
  }

  /**
   * `POST /tables/:slug/rows/google-drive`: the Google token the browser got (one hour,
   * `drive.file`) and the files the Picker returned. The token is never stored.
   */
  static readonly googleDriveInsertBody = () => {
    return {
      accessToken: requiredText(4096),
      fileIds: z
        .array(z.string().trim().regex(GOOGLE_DRIVE_FILE_ID_PATTERN))
        .min(1)
        .max(GOOGLE_DRIVE_MAX_FILES),
    }
  }

  /** `POST /tables/:slug/rows/google-drive/documents`: a new Docs, Sheets or Slides file. */
  static readonly googleDriveDocumentBody = () => {
    return {
      accessToken: requiredText(4096),
      title: requiredText(255),
      kind: z.enum(GOOGLE_DOCUMENT_KIND),
    }
  }

  // ── Read ───────────────────────────────────────────────────────────
  static readonly tableRowPaginatedQuery = () => {
    return z.looseObject({
      ...ValidatorRules.paginationFields(),
      search: ValidatorRules.search(),
      // excludeLinked filter: hides already linked records (autocomplete 1:1/N:N).
      excludeLinked: ValidatorRules.boolFlag(),
      relationshipId: z.string().trim().max(255).optional(),
      excludeSide: z.enum(RELATIONSHIP_SIDE).optional(),
      excludeForRecordId: z.string().trim().max(255).optional(),
      // Self-relationship: hides the edited record itself from the list of
      // candidates (it only has an effect when the target table is the same one).
      excludeSelfId: z.string().trim().max(255).optional(),
      // Relationship picker: a draft (form opened and abandoned) is not a
      // selectable record and showed up with the raw `_id` as the label.
      excludeDrafts: ValidatorRules.boolFlag(),
      // Documents layout: only the rows the reader marked as favorites
      // (the virtual "Favoritos" folder).
      favorites: ValidatorRules.boolFlag(),
      // An opt-in projection: comma-separated slugs with the fields the
      // view renders; missing = all. Declared here, and not left
      // to `.loose()`, because the use-case reads it as a string and because
      // `row-query` needs to tell it from a dynamic filter (a table
      // may have a field with the slug `fields`).
      fields: z.string().trim().max(2048).optional(),
    })
    // Os filtros dinamicos chegam com o slug do campo como chave, entao o
    // objeto nao pode descartar o que nao declara (`looseObject`).
  }

  static readonly tableRowExportCsvQuery = () => {
    return z.looseObject({
      search: ValidatorRules.search(),
      // Browser time zone: a date with time comes out in the CSV as it came out on the screen.
      timeZone: ValidatorRules.timeZone(),
    })
  }

  static readonly tableRowImportCsvQuery = () => {
    return {
      // Browser time zone: a date with time is read as the export wrote it.
      timeZone: ValidatorRules.timeZone(),
    }
  }

  static readonly bulkIdsBody = () => {
    return { ids: ValidatorRules.bulkIds(ROW_BULK_IDS_MAX) }
  }

  static readonly bulkUpdateBody = () => {
    return {
      ids: ValidatorRules.bulkIds(ROW_BULK_IDS_MAX),
      data: ValidatorRules.atLeastOneField(ValidatorRules.rowBody()),
    }
  }

  /**
   * Put several rows in and take them out of folders (nodes of a CATEGORY):
   * `addIds` joins the value of the CATEGORY `fieldId` without removing what
   * is there (one item in several folders), `removeIds` leaves. "Move to" is
   * the `bulk-update` with the whole value.
   */
  static readonly bulkCategoryBody = () => {
    return {
      ids: ValidatorRules.bulkIds(ROW_BULK_IDS_MAX),
      fieldId: objectId(),
      addIds: z
        .array(z.string().trim().min(1).max(255))
        .max(ROW_BULK_IDS_MAX)
        .optional(),
      removeIds: z
        .array(z.string().trim().min(1).max(255))
        .max(ROW_BULK_IDS_MAX)
        .optional(),
    }
  }

  /**
   * Whole column transfer in Kanban.
   *
   * `from` and `to` are **dropdown option ids**, and `null` means "no
   * column". The list field slug does **not** come from the client: whoever resolves it is the
   * use-case, by the same rule as the board. Accepting a slug here would open the door
   * the security review closed — `orderFieldSlug: "trashed"` would store
   * numbers in the trash field and make the cards vanish; `"creator"` would rewrite
   * the authorship the guards themselves depend on.
   */
  static readonly tableRowBulkMoveListBody = () => {
    return {
      from: z.string().trim().max(255).nullable(),
      to: z.string().trim().max(255).nullable(),
    }
  }

  static readonly tableRowReorderBody = () => {
    return {
      /** Slug of the order field managed by the view (kanban: `ordem-kanban`). */
      field: requiredText(),
      items: z
        .array(
          z.object({
            _id: objectId(),
            order: z.number().int().min(0),
          }),
        )
        .min(1)
        .max(500),
    }
  }

  // ── Reaction and rating ────────────────────────────────────────────────
  static readonly tableRowReactionBody = () => {
    return {
      type: z.enum(REACTION_TYPE),
      field: z.string().trim().max(255),
    }
  }

  static readonly tableRowEvaluationBody = () => {
    return {
      // The screen's star scale (1 to 5); 0 is left for whoever clears the grade.
      value: z.number().min(0).max(5),
      field: z.string().trim().max(255),
    }
  }

  /**
   * The `@` picker of the card comment: who reads the table and the row,
   * searching by name, with a short page like `GET /users/lookup`.
   */
  static readonly mentionCandidatesQuery = () => {
    return {
      search: ValidatorRules.search(),
      page: ValidatorRules.page(),
      perPage: z.coerce.number().int().min(1).max(20).default(10),
    }
  }

  /** `:slug` + `:_id` + `:messageId`: points to a forum message. */
  static readonly forumMessageParams = () => {
    return {
      ...slugIdParams(),
      messageId: z.string().trim().max(255),
    }
  }

  /**
   * Forum message body. Create and edit validate the same fields, but
   * each one gets its own node: the Zod node carries its own options.
   */
  static readonly forumMessageBody = () => {
    return {
      text: z
        .string()
        .max(1024 * 1024)
        .optional(),
      attachments: z.array(z.string().trim().max(255)).optional(),
      mentions: z.array(z.string().trim().max(255)).optional(),
      replyTo: optionalText(),
    }
  }
}
export type WorkspaceRowDeletePayload = z.infer<
  typeof WorkspaceRowShowValidator
>
export type WorkspaceRowArchivePayload = z.infer<
  typeof WorkspaceRowShowValidator
>
export type WorkspaceRowUnarchivePayload = z.infer<
  typeof WorkspaceRowShowValidator
>

export type WorkspaceRowPreviewPayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  z.infer<typeof WorkspaceRowPreviewValidator>['query']
>

/**
 * The raw listing query: params, dynamic filters (field slug as the
 * key) and known parameters. It goes in its own member, beside whoever reads:
 * the filters index does not hold the `actor`.
 */
export type WorkspaceRowPaginateQuery = Merge<
  Merge<z.infer<typeof WorkspaceRowPurgeValidator>, RowRawFilters>,
  z.infer<typeof WorkspaceRowPaginateValidator>['query']
>

/** The raw export query, like the listing one (`WorkspaceRowPaginateQuery`). */
export type WorkspaceRowExportCsvQuery = Merge<
  Merge<z.infer<typeof WorkspaceRowPurgeValidator>, RowRawFilters>,
  z.infer<typeof WorkspaceRowExportCsvValidator>['query']
>

// ── Bulk operations ────────────────────────────────────────────────

/**
 * Ceiling of `ids` of the row bulk operations.
 *
 * Narrower than `BULK_IDS_MAX`: each id goes through the row access guard,
 * one query per id. The screen only selects within the page (at most
 * 100), so 200 does not cut real use.
 */
export const ROW_BULK_IDS_MAX = 200

export type WorkspaceRowBulkArchivePayload = Merge<
  z.infer<typeof WorkspaceRowPurgeValidator>,
  z.infer<typeof WorkspaceRowBulkDeleteValidator>['body']
>
export type WorkspaceRowBulkUnarchivePayload = WorkspaceRowBulkArchivePayload
export type WorkspaceRowBulkDeletePayload = WorkspaceRowBulkArchivePayload

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceRowAutoSaveValidator = z.object({
  params: z.object(slugParams()),
  query: z.object(ValidatorRules.autoSaveQuery()),
  body: ValidatorRules.rowBody(),
})

export const WorkspaceRowBulkDeleteValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.bulkIdsBody()),
})

export const WorkspaceRowBulkMoveListValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.tableRowBulkMoveListBody()),
})

export const WorkspaceRowBulkUnarchiveValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.bulkIdsBody()),
})

export const WorkspaceRowBulkArchiveValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.bulkIdsBody()),
})

export const WorkspaceRowBulkCategoryValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.bulkCategoryBody()),
})

export const WorkspaceRowBulkUpdateValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.bulkUpdateBody()),
})

export const WorkspaceRowCreateValidator = z.object({
  params: z.object(slugParams()),
  body: ValidatorRules.rowBody(),
})

export const WorkspaceRowGoogleDriveInsertValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.googleDriveInsertBody()),
})

export const WorkspaceRowGoogleDriveDocumentCreateValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.googleDriveDocumentBody()),
})

export const WorkspaceRowDeleteValidator = z.object(slugIdParams())

export const WorkspaceRowPurgeValidator = z.object(slugParams())

export const WorkspaceRowEvaluationValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object(WorkspaceRowsSchemas.tableRowEvaluationBody()),
})

export const WorkspaceRowExportCsvValidator = z.object({
  params: z.object(slugParams()),
  query: WorkspaceRowsSchemas.tableRowExportCsvQuery(),
})

export const WorkspaceRowForumMentionsValidator = z.object(slugParams())

export const WorkspaceRowForumMessageCreateValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object(WorkspaceRowsSchemas.forumMessageBody()),
})

export const WorkspaceRowForumMessageDeleteValidator = z.object(
  WorkspaceRowsSchemas.forumMessageParams(),
)

export const WorkspaceRowForumMessageMentionReadValidator = z.object(
  WorkspaceRowsSchemas.forumMessageParams(),
)

export const WorkspaceRowForumMessageUpdateValidator = z.object({
  params: z.object(WorkspaceRowsSchemas.forumMessageParams()),
  body: z.object(WorkspaceRowsSchemas.forumMessageBody()),
})

export const WorkspaceRowImportCsvStatusValidator = z.object(
  WorkspaceRowsSchemas.tableRowImportCsvStatusParams(),
)

export const WorkspaceRowImportCsvTemplateValidator = z.object(slugParams())

export const WorkspaceRowImportCsvValidator = z.object({
  params: z.object(slugParams()),
  query: z.object(WorkspaceRowsSchemas.tableRowImportCsvQuery()),
})

export const WorkspaceRowMentionCandidatesValidator = z.object({
  params: z.object(slugIdParams()),
  query: z.object(WorkspaceRowsSchemas.mentionCandidatesQuery()),
})

export const WorkspaceRowPaginateValidator = z.object({
  params: z.object(slugParams()),
  query: WorkspaceRowsSchemas.tableRowPaginatedQuery(),
})

export const WorkspaceRowPreviewValidator = z.object({
  params: z.object(slugParams()),
  query: z.object(WorkspaceRowsSchemas.tableRowPreviewQuery()),
})

export const WorkspaceRowReactionValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object(WorkspaceRowsSchemas.tableRowReactionBody()),
})

export const WorkspaceRowUnarchiveValidator = z.object(slugIdParams())

export const WorkspaceRowReorderValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRowsSchemas.tableRowReorderBody()),
})

export const WorkspaceRowArchiveValidator = z.object(slugIdParams())

export const WorkspaceRowShowBySlugValidator = z.object(
  WorkspaceRowsSchemas.tableRowShowBySlugParams(),
)

export const WorkspaceRowShowValidator = z.object(slugIdParams())

export const WorkspaceRowFavoriteValidator = z.object({
  params: z.object(slugIdParams()),
  body: z.object({ favorite: z.boolean() }),
})

export const WorkspaceRowFavoritesValidator = z.object(slugParams())

export const WorkspaceRowHistoryValidator = z.object(slugIdParams())

export const WorkspaceRowFileVersionsValidator = z.object(
  WorkspaceRowsSchemas.tableRowFileParams(),
)

export const WorkspaceRowFileVersionCreateValidator = z.object({
  params: z.object(WorkspaceRowsSchemas.tableRowFileParams()),
  // The new file already went up through the `/files` multipart: only its id here.
  body: z.object({ storage: objectId() }),
})

export const WorkspaceRowFileVersionRestoreValidator = z.object({
  ...WorkspaceRowsSchemas.tableRowFileParams(),
  versionId: objectId(),
})

export const WorkspaceRowUpdateValidator = z.object({
  params: z.object(slugIdParams()),
  body: ValidatorRules.rowBody(),
})

// ── What the client sends (`architecture.md` §10) ──────────────────────
// The route params and the body in one object, as the mutations take them: the
// slug and the row id go to the path, `data` is the dynamic body.

type RowPathParams = z.infer<typeof WorkspaceRowDeleteValidator>
type RowBody = z.infer<typeof WorkspaceRowCreateValidator>['body']

export type WorkspaceRowCreatePayload = {
  slug: RowPathParams['slug']
  data: RowBody
}

export type WorkspaceRowUpdatePayload = {
  slug: RowPathParams['slug']
  rowId: RowPathParams['_id']
  data: RowBody
}

/** Without `rowId` the first save creates the draft; after it, the same row is updated. */
export type WorkspaceRowAutoSavePayload = {
  slug: RowPathParams['slug']
  rowId?: RowPathParams['_id']
  data: RowBody
}

export type WorkspaceRowBulkUpdatePayload = Merge<
  { slug: RowPathParams['slug'] },
  z.infer<typeof WorkspaceRowBulkUpdateValidator>['body']
>

/** The Google token (one hour, `drive.file`) and the Drive files the Picker returned. */
export type WorkspaceRowGoogleDriveInsertPayload = Merge<
  z.infer<typeof WorkspaceRowGoogleDriveInsertValidator>['params'],
  z.infer<typeof WorkspaceRowGoogleDriveInsertValidator>['body']
>

export type WorkspaceRowGoogleDriveDocumentCreatePayload = Merge<
  z.infer<typeof WorkspaceRowGoogleDriveDocumentCreateValidator>['params'],
  z.infer<typeof WorkspaceRowGoogleDriveDocumentCreateValidator>['body']
>

/** Trash, restore or delete one row. `trashFirst` (DELETE only) trashes an active row first. */
export type WorkspaceRowActionPayload = {
  slug: RowPathParams['slug']
  rowId: RowPathParams['_id']
  trashFirst?: boolean
}

export type WorkspaceRowReactionPayload = Merge<
  { tableSlug: RowPathParams['slug']; rowId: RowPathParams['_id'] },
  z.infer<typeof WorkspaceRowReactionValidator>['body']
>

export type WorkspaceRowEvaluationPayload = Merge<
  { tableSlug: RowPathParams['slug']; rowId: RowPathParams['_id'] },
  z.infer<typeof WorkspaceRowEvaluationValidator>['body']
>
