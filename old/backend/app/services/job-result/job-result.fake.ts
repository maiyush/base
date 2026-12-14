import type { FinalJobEvent } from './job-result.contract'
import { JobResultContract } from './job-result.contract'

/**
 * The final job events in memory, for unit specs (`domain.md` §10): no Redis.
 * `results` holds what each `<namespace>:<jobId>` key would.
 */
// shortcut: the TTL is ignored; a spec that needs expiry deletes the key.
export class JobResultFake extends JobResultContract {
  readonly results = new Map<string, FinalJobEvent>()

  save(
    namespace: string,
    jobId: string,
    result: FinalJobEvent,
    _ttlMs: number,
  ): Promise<void> {
    this.results.set(this.key(namespace, jobId), structuredClone(result))
    return Promise.resolve()
  }

  read(namespace: string, jobId: string): Promise<FinalJobEvent | null> {
    const result = this.results.get(this.key(namespace, jobId))
    if (!result) return Promise.resolve(null)
    return Promise.resolve(structuredClone(result))
  }

  private key(namespace: string, jobId: string): string {
    return `${namespace}:${jobId}`
  }
}
