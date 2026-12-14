import type { Merge } from '../../merge.js'
import { ROW_FILE_BATCH_MAX_FILES } from '../../records/row-file-batch.js'
import {
  z,
  objectId,
  slugParams,
  optionalText,
  requiredText,
} from '../../validator.js'

export type RowFileBatchTableParams = z.infer<
  typeof WorkspaceFileBatchUploadValidator
>

/** The schema pieces of workspace/file-batches: Zod factories its validators share. */
export class WorkspaceFileBatchesSchemas {
  /**
   * The table `:slug` + the batch `:batchId`.
   *
   * Mirrors `ForumMessageParamsValidator` (`row/rows/rows.validator.ts`), which is
   * the precedent of a route with more than one path parameter.
   */
  static readonly rowFileBatchParams = () => {
    return {
      ...slugParams(),
      batchId: objectId(),
    }
  }

  /**
   * A batch entry, as the modal returns it.
   *
   * `path` and `storage` are the two transports, and exactly one of them comes
   * filled: `path` when the binary is still inside the `.zip`, `storage`
   * when the browser already uploaded it through the pre-signed multipart. The use-case requires
   * that exclusivity -- here the schema only guarantees shape.
   */
  private static readonly commitEntry = () => {
    return z.object({
      path: optionalText(1024),
      storage: objectId().nullable().optional(),
      name: requiredText(),
      title: requiredText(),
    })
  }

  /**
   * The commit body.
   *
   * An optional `batchId` is what joins the two paths into a single endpoint: with it, the
   * batch already exists (it came from the `archive` route) and the body only carries the edited
   * titles and the mapping; without it, the batch is born here, with the files the
   * browser already uploaded.
   */
  static readonly rowFileBatchCommitBody = () => {
    return {
      batchId: objectId().nullable().optional(),
      titleFieldId: objectId(),
      fileFieldId: objectId(),
      // The folder open on the Documents layout: every row of the batch is
      // born inside it.
      categoryFieldId: objectId().nullable().optional(),
      categoryIds: z
        .array(z.string().trim().min(1).max(255))
        .max(20)
        .optional(),
      entries: z
        .array(WorkspaceFileBatchesSchemas.commitEntry())
        .min(1)
        .max(ROW_FILE_BATCH_MAX_FILES),
    }
  }
}

type RowFileBatchCommitBody = z.infer<
  typeof WorkspaceFileBatchCommitValidator
>['body']

export type WorkspaceFileBatchCommitPayload = Merge<
  RowFileBatchTableParams,
  RowFileBatchCommitBody
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceFileBatchUploadValidator = z.object(slugParams())

export const WorkspaceFileBatchCommitValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceFileBatchesSchemas.rowFileBatchCommitBody()),
})

export const WorkspaceFileBatchStatusValidator = z.object(
  WorkspaceFileBatchesSchemas.rowFileBatchParams(),
)

/** The `.zip` upload: multipart, the archive goes as `file`. */
export type WorkspaceFileBatchUploadPayload = Merge<
  z.infer<typeof WorkspaceFileBatchUploadValidator>,
  { file: File }
>
