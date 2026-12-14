/**
 * The final event of a queue job, kept for a while for whoever joins the
 * room after the job finished (the tab that reloaded, the one that just opened).
 *
 * It lives in Redis, not in a process `Map`: with more than one API replica,
 * the worker that finished the job and the socket where the tab reconnects may be
 * different processes, and one's `Map` is not seen by the other -- the screen
 * stayed stuck on a bar that never completed.
 */
export type FinalJobEvent = {
  readonly kind: 'completed' | 'error'
  readonly event: Record<string, unknown>
}

export abstract class JobResultContract {
  /** Stores the final event of `jobId` in the namespace, for `ttlMs`. */
  abstract save(
    namespace: string,
    jobId: string,
    result: FinalJobEvent,
    ttlMs: number,
  ): Promise<void>

  /** The stored final event, or `null` (never existed, or already expired). */
  abstract read(namespace: string, jobId: string): Promise<FinalJobEvent | null>
}
