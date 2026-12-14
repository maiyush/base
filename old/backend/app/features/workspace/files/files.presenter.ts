import type { Merge, Storage as StorageRecord } from '@lowcodejs/shared'

import type { StoragePresignedPart } from '#services/storage/storage.contract'

/** The multipart the destination opened, and where each part goes. */
export type FileUploadPlan = {
  uploadId: string | null
  partSize: number
  partCount: number
  parts: StoragePresignedPart[]
}

/** The answer of `POST /files`: the record born PENDING and its upload plan. */
export type FileOpenedUploadView = Merge<
  { file: StorageRecord },
  FileUploadPlan
>

/**
 * Stored-file read models → the response shapes of the file actions. The
 * other actions answer the record as the repository reads it.
 */
export class FilePresenter {
  static openedUpload(
    file: StorageRecord,
    plan: FileUploadPlan,
  ): FileOpenedUploadView {
    return {
      file,
      uploadId: plan.uploadId,
      partSize: plan.partSize,
      partCount: plan.partCount,
      parts: plan.parts,
    }
  }
}
