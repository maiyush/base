import type { WorkspaceScopeInput } from '#core/tenant-scope'
import { z, ValidatorRules } from '#core/validator'

export const STORAGE_OPTIMIZATION_QUEUE_NAME = 'storage-optimization'

export const STORAGE_OPTIMIZATION_JOB = { OPTIMIZE: 'optimize' } as const

export type OptimizeJobPayload = {
  readonly storageId: string
  /**
   * The environment where the file lives, with the `storagePrefix` that is part of the
   * key. The enqueue runs inside the request, the worker runs later and outside it:
   * without carrying the plan in the payload, the worker would look for the document in the
   * wrong environment and the object in the wrong prefix.
   */
  readonly workspace?: WorkspaceScopeInput | null
}

/**
 * Image to WebP conversion queue.
 *
 * It exists because in the multipart upload the binary never goes through the application: the
 * Sharp no longer had a place to run inside the request. The conversion happens
 * after complete, over the object already written to the target.
 */
/**
 * The payload checked at the worker entry (`QueueWorker.payloadOf`,
 * `backend.md` §4.12). `workspace` optional because of the job stored before the
 * enqueue captured the plan.
 */
export const OptimizeJobProcessValidator = z.object({
  storageId: z.string(),
  workspace: ValidatorRules.jobWorkspace().optional(),
})

export abstract class StorageOptimizationQueueContract {
  abstract enqueue(payload: OptimizeJobPayload): Promise<string>
  abstract close(): Promise<void>
}
