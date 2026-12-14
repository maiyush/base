import {
  identifier,
  isoDateTime,
  ValidatorRules,
  z,
  optionalField,
} from '../../validator.js'

/** Entry of the `storage/files` slice. Single source of the routes' JSON Schema. */

/**
 * Absolute ceiling of an upload, in bytes. It is not the business rule — that comes from the
 * Setting's `FILE_UPLOAD_MAX_SIZE` and is checked in the use-case, which can read the
 * database. Here it is only the limit above which it is not even worth opening the multipart: S3
 * itself refuses an object larger than 5 TiB, and the product stops at 15 GiB.
 */
const MAX_UPLOAD_SIZE = 15 * 1024 * 1024 * 1024

/** The schema pieces of workspace/files: Zod factories its validators share. */
export class WorkspaceFilesSchemas {
  static readonly fileCreateBody = () => {
    return {
      fileName: z.string().trim().min(1).max(255),
      mimeType: z.string().trim().min(1).max(255),
      size: z.number().int().positive().max(MAX_UPLOAD_SIZE),
      /**
       * Fixed name, for what overwrites instead of piling up (system logo,
       * menu icon). The same semantics as `staticName` of `storage/storages`.
       */
      staticName: optionalField(z.string().trim().min(1).max(255)),
    }
  }

  static readonly fileCompleteBody = () => {
    return {
      parts: z
        .array(
          z.object({
            partNumber: z.number().int().positive(),
            // S3 returns the ETag in quotes in the header; the client passes on the raw
            // value, and normalizing here avoids a complete that fails only at the end because
            // of two characters. And `parse` and not `transform` because it runs
            // **before** the rules: an ETag that was only quotes arrives empty at
            // `minLength` instead of passing.
            eTag: z
              .string()
              .max(255)
              .transform((value) => value.replaceAll('"', ''))
              .pipe(z.string().trim().min(1).max(255)),
          }),
        )
        .min(1),
    }
  }

  static readonly fileDownloadQuery = () => {
    return {
      /** Forces `Content-Disposition: attachment` on the signed URL. */
      download: ValidatorRules.boolFlag(),
    }
  }

  static readonly fileChangesQuery = () => {
    return {
      /**
       * Mark of the last successful sync. Missing brings everything, which is what
       * the agent needs on the first run. ISO 8601 because it is **what this route
       * returns**: the response `since` comes from `updatedAt.toISOString()`, and the
       * agent hands it back for the next page.
       */
      since: isoDateTime().optional(),
      perPage: z.coerce.number().int().positive().max(500).default(200),
    }
  }

  static readonly fileReceivePartParams = () => {
    return {
      uploadId: z
        .string()
        .trim()
        .regex(/^[0-9a-f]{32}$/),
      partNumber: z.coerce.number().int().positive(),
    }
  }
}

export type WorkspaceFileCreatePayload = z.infer<
  typeof WorkspaceFileCreateValidator
>

export type WorkspaceFileCompletePayload = z.infer<
  typeof WorkspaceFileCompleteValidator
>['body']

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceFileChangesValidator = z.object(
  WorkspaceFilesSchemas.fileChangesQuery(),
)

export const WorkspaceFileCompleteValidator = z.object({
  params: z.object(identifier()),
  body: z.object(WorkspaceFilesSchemas.fileCompleteBody()),
})

export const WorkspaceFileCreateValidator = z.object(
  WorkspaceFilesSchemas.fileCreateBody(),
)

export const WorkspaceFileDeleteValidator = z.object(identifier())

export const WorkspaceFileDownloadValidator = z.object({
  params: z.object(identifier()),
  query: z.object(WorkspaceFilesSchemas.fileDownloadQuery()),
})

export const WorkspaceFilePartsValidator = z.object(identifier())

export const WorkspaceFileReceivePartValidator = z.object(
  WorkspaceFilesSchemas.fileReceivePartParams(),
)
