import { defineConfig } from 'vitest/config'

import { sharedPlugins, sharedTest } from './vitest.shared'

/**
 * Static suite: reads artifacts and schemas, and starts nothing.
 *
 * A config separate from the `e2e` one: the name pattern is `*.unit.spec.ts`, and it runs in
 * parallel, without `setup.e2e.ts`, which opens a Mongo connection these
 * tests do not use (`architecture.md` §8).
 */
export default defineConfig({
  plugins: sharedPlugins,
  test: {
    ...sharedTest,
    // A spec beside what it covers (`backend.md` §7): app, the env reader in
    // `start/`, the guard-rail scripts (including the build one) and the pure part
    // of seeders and migrations.
    include: [
      'app/**/*.unit.spec.ts',
      'start/**/*.unit.spec.ts',
      'scripts/**/*.unit.spec.ts',
      'database/**/*.unit.spec.ts',
    ],
    setupFiles: ['./tests/setup.unit.ts'],
  },
})
