import type {
  Merge,
  RowFileBatchTableParams,
  WorkspaceFileBatchStatusValidator,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

/** Only the batch owner reads it. */
export type WorkspaceFileBatchStatusPayload = Merge<
  z.infer<typeof WorkspaceFileBatchStatusValidator>,
  WithActor
>

/** The `.zip` arrives through the multipart, which does not go through a body validator. */
export type WorkspaceFileBatchUploadPayload = Merge<
  RowFileBatchTableParams,
  Merge<WithActor, { readonly filename: string; readonly buffer: Buffer }>
>
