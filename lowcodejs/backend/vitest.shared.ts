import swc from 'unplugin-swc'
import tsconfigPaths from 'vite-tsconfig-paths'
import type { ViteUserConfig } from 'vitest/config'

/**
 * Shared base of the two configs (`vitest.unit` and `vitest.e2e`, the latter with
 * the `e2e` and `import` projects): transpilation plugins, coverage and
 * exclusions. Each config adds only what actually diverges.
 */
export const sharedPlugins: ViteUserConfig['plugins'] = [
  tsconfigPaths(),
  swc.vite({
    jsc: {
      parser: {
        syntax: 'typescript',
        decorators: true,
        dynamicImport: true,
      },
      transform: {
        legacyDecorator: true,
        decoratorMetadata: true,
      },
      target: 'es2024',
    },
  }),
]

const IGNORED: string[] = [
  'node_modules/',
  'build/',
  '**/*.config.*',
  '**/coverage/**',
]

export const sharedTest = {
  root: './',
  globals: true,
  environment: 'node' as const,
  // `isolated-vm` requires the flag from Node 20 on (_doc-lib/isolated-vm.md#requirements);
  // the worker runs the real addon, like the server.
  execArgv: ['--no-node-snapshot'],
  coverage: {
    provider: 'v8' as const,
    reporter: ['text', 'json', 'html'],
    exclude: IGNORED,
    // Coverage gate (`backend-fastify.md` §8): `test:coverage` fails
    // when coverage drops below the floor. Floor = the e2e suite on Mongo on
    // 2026-10-14 (60.44% / 48.13% / 73.19% / 63.96%), rounded down.
    thresholds: {
      statements: 60,
      branches: 48,
      functions: 73,
      lines: 63,
    },
  },
  exclude: IGNORED,
}
