import 'reflect-metadata'

import { config } from 'dotenv'
import { afterAll, beforeAll, beforeEach, expect, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type * as KernelModule from '#start/kernel'
import {
  saveWorkerSeed,
  useIsolatedDatabases,
} from '#tests/database-lifecycle-fixtures'
import { sendRequestsFromTheApp } from '#tests/request-origin-fixtures'
import { workerReuse, workerTag } from '#tests/worker-fixtures'

config({ path: '.env.test', override: true })

// One Redis namespace per worker: the workers run side by side on the same Redis,
// and a quota or a queue of one would be read (and reset) by another
// (`tooling.md` §10.6, `backend.md` §5.7 item 15). Before the kernel import, which
// reads `Env`.
process.env.REDIS_KEY_PREFIX = `lowcodejs:test:${workerTag()}`

// The S3 test storage is MinIO on localhost (`tests/upload-fixtures.ts`),
// and the outbound guard refuses a private endpoint unless this is on. Only the
// e2e suite turns it on; production never does (`docs/ENV.md`).
process.env.STORAGE_ALLOW_PRIVATE_ENDPOINT = 'true'

sendRequestsFromTheApp()

// Spec fixtures and cleanup run outside a request, and the `ScopedCollection` scope
// throws with no plane in the context. Outside `beforeAll` on purpose: it is a module
// variable, not `AsyncLocalStorage`; it must apply from the spec's evaluation on.
TenantScope.setScopeFallbackForTests()

useIsolatedDatabases('test')

/**
 * The migration specs (and their runner's) run the script against the raw database
 * and never started the kernel; starting it there would change the state the script finds
 * (`onReady` loads the extension registry).
 */
// The `database/` folder at the backend root, and not any `/database/` in the
// path: `app/services/database/` needs the kernel (the DI registry).
const WITHOUT_KERNEL = `${process.cwd()}/database/`

let booted: typeof KernelModule.kernel | null = null

// The `kernel.ready()`/`kernel.close()` pair every e2e spec wrote. Registered
// AFTER `useIsolatedDatabases`: `beforeAll` runs in registration order (the
// client opens before the boot, and the database plugin finds it) and
// `afterAll` in reverse (the kernel closes before the databases go down).
//
// The kernel is imported in here, and not at the top: the import reads `Env`, which
// needs the `config()` above already applied.
//
// In the `e2e` project (`isolate: false`) the module cache lives as long as the
// worker: the kernel import answers the same instance, `ready()` is idempotent, and
// the kernel stays up for the next file; only the first file of the worker saves
// the seed (`tooling.md` §10.6, _doc-lib/vitest.md#config/isolate). In the isolated
// project each file boots and closes its own, as before.
beforeAll(async () => {
  if (expect.getState().testPath?.startsWith(WITHOUT_KERNEL)) return
  const { kernel } = await import('#start/kernel')
  await kernel.ready()
  booted = kernel
  if (workerReuse()) await saveWorkerSeed()
})

afterAll(async () => {
  if (workerReuse()) {
    // The next file of the worker starts from the real objects: a spy, a stubbed
    // env or global, or fake timers a spec left behind does not cross the file
    // (what `isolate: true` gave for free). Each test already ran: what they
    // prove does not change.
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    return
  }
  await booted?.close()
  booted = null
})

// The quotas live in Redis, which is not recreated like the test databases, and the
// authentication ones count in a 15-minute window: every request of the suite comes from
// 127.0.0.1, and the attempts of one test (or of the previous round) would block the
// next. Reset before each test; the spec that measures a quota fills it inside
// its own test. Only this worker's namespace (`REDIS_KEY_PREFIX` above).
beforeEach(async () => {
  if (booted === null) return
  const { resetAllRateLimits } = await import('#tests/rate-limit-fixtures')
  await resetAllRateLimits()
})
