import type {
  RowFileBatchCounters,
  RowFileBatchEntry,
  RowFileBatchFailure,
  TRowFileBatchStatus,
} from '../../records/row-file-batch.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** A batch of files that becomes rows. */
export const WorkspaceFileBatchShowResponse = DocumentResponse.extend({
  table: z.string(),
  archiveStorage: z.string().nullable(),
  entries: z.array(z.custom<RowFileBatchEntry>()),
  titleFieldId: z.string().nullable(),
  fileFieldId: z.string().nullable(),
  owner: z.string(),
  status: z.custom<TRowFileBatchStatus>(),
  jobId: z.string().nullable(),
  counters: z.custom<RowFileBatchCounters>(),
  failures: z.array(z.custom<RowFileBatchFailure>()),
  committedAt: z.string().nullable(),
})
export type WorkspaceFileBatchShowResponse = z.infer<
  typeof WorkspaceFileBatchShowResponse
>

/** What the batch commit returns. */
export const WorkspaceFileBatchCommitResponse = z.object({
  batchId: z.string(),
  jobId: z.string(),
})
export type WorkspaceFileBatchCommitResponse = z.infer<
  typeof WorkspaceFileBatchCommitResponse
>
