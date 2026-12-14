import { inject } from 'vitest'

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- module augmentation merges only into an interface (https://vitest.dev/config/provide)
  export interface ProvidedContext {
    /** One per `vitest run` (`tests/global-setup.ts`): two runs never share a name. */
    testRunId: string
  }
}

/**
 * The name of this worker in this run: `<run>_w<id>`. `VITEST_POOL_ID` is the
 * worker slot (1..maxWorkers), stable while the worker lives; the run id keeps two
 * `vitest run` side by side (a Mongo and a Postgres round) apart. Databases, Redis
 * namespace and bucket of the worker carry it (`tooling.md` §10.6,
 * _doc-lib/vitest.md#config/globalsetup).
 */
export function workerTag(): string {
  return `${inject('testRunId')}_w${process.env.VITEST_POOL_ID ?? '1'}`
}

/**
 * Whether the files of this worker share one kernel and one pair of databases
 * (`isolate: false`, project `e2e`). The project sets it in `test.env`; the
 * isolated project leaves it out and boots per file, as before.
 */
export function workerReuse(): boolean {
  return process.env.TEST_WORKER_REUSE === 'true'
}
