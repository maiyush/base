import { defineConfig } from 'vitest/config'

import { sharedPlugins, sharedTest } from './vitest.shared'

/**
 * Specs that cannot share a worker's module cache, with the reason; they run in the
 * `e2e-isolated` project, one fresh module graph per file (`tooling.md` §10.6,
 * _doc-lib/vitest.md#config/isolate, https://vitest.dev/config/isolate).
 */
const ISOLATED = [
  // Standalone migrations and seeder: the script runs through `child_process`
  // against an empty database, without the kernel (`setup.e2e.ts`, `WITHOUT_KERNEL`).
  'database/**/*.e2e.spec.ts',
  // `vi.mock` of a module the kernel imports: the mock would stay in the cache
  // for the next files of the worker.
  'app/extensions/core/modules/repository/repository.e2e.spec.ts',
  'app/extensions/core/modules/repository/apps/install/install.e2e.spec.ts',
  'app/extensions/core/modules/repository/apps/list/list.e2e.spec.ts',
  // Opens a real port on `kernel.server` and leaves it listening.
  'app/hooks/content-disposition/content-disposition.e2e.spec.ts',
  // Reloads the template catalog of the container's `TemplateService` from a
  // temporary folder: the next file of the worker would list that catalog.
  'app/services/template/template-scan.e2e.spec.ts',
]

/**
 * E2E suite: starts the kernel and talks to a real database. Three projects:
 *
 * - `e2e`: `<x>.e2e.spec.ts` beside what it covers (`architecture.md` §3, §8). The
 *   files run in parallel workers (`maxWorkers`), each worker with its own databases
 *   and Redis namespace and **one** kernel for all its files (`isolate: false`,
 *   `TEST_WORKER_REUSE`; `tests/setup.e2e.ts`, `tests/database-lifecycle-fixtures.ts`).
 * - `e2e-isolated`: the specs of `ISOLATED`, also in parallel, but with a fresh
 *   module graph, kernel and databases per file.
 * - `import`: the cross-installation import plugin (`*.import.spec.ts`).
 *   The destination is another server (`mongo-target`, 27019) and the source must be
 *   up (`mongo-source`, 27018); see `backend/docker-compose.yml` (profile
 *   `import`). `pnpm test:import`. The source is one shared database, read and
 *   written by the specs: one file at a time
 *   (_doc-lib/vitest.md#config/fileparallelism).
 *
 * `maxWorkers` is the machine's parallelism by default; the CI fixes it with
 * `TEST_MAX_WORKERS` to the runner's cores (_doc-lib/vitest.md#config/maxworkers,
 * https://vitest.dev/config/maxworkers). The project inherits plugins and the
 * `test` from here (`extends: true`, Vitest 5's default; _doc-lib/vitest.md#projects).
 */
export default defineConfig({
  plugins: sharedPlugins,
  test: {
    ...sharedTest,
    testTimeout: 60000,
    hookTimeout: 60000,
    maxWorkers: Number(process.env.TEST_MAX_WORKERS) || undefined,
    projects: [
      {
        test: {
          name: 'e2e',
          isolate: false,
          env: { TEST_WORKER_REUSE: 'true' },
          globalSetup: ['./tests/global-setup.ts'],
          setupFiles: ['./tests/setup.e2e.ts'],
          include: [
            'app/**/*.e2e.spec.ts',
            'start/**/*.e2e.spec.ts',
            'database/**/*.e2e.spec.ts',
          ],
          exclude: [...sharedTest.exclude, ...ISOLATED],
        },
      },
      {
        test: {
          name: 'e2e-isolated',
          globalSetup: ['./tests/global-setup.ts'],
          setupFiles: ['./tests/setup.e2e.ts'],
          include: ISOLATED,
        },
      },
      {
        test: {
          name: 'import',
          fileParallelism: false,
          globalSetup: ['./tests/global-setup.ts'],
          setupFiles: [
            './app/extensions/core/tools/installation-import/test/setup.import.ts',
          ],
          include: [
            'app/extensions/core/tools/installation-import/**/*.import.spec.ts',
          ],
        },
      },
    ],
  },
})
