import { vi } from 'vitest'

/**
 * The test `createIsomorphicFn`.
 *
 * In the app, the TanStack Start plugin rewrites each `createIsomorphicFn()` at
 * build time: the browser bundle keeps the `.client()` branch and the server one the
 * `.server()`. Vitest runs without that plugin (`vitest.config.ts`), and the
 * library stub always calls `.server()`, so a jsdom test would exercise the
 * wrong branch. Here the choice happens at call time, by the test file
 * environment: jsdom is the browser, node is the server; the same cut the plugin makes
 * at build time.
 */
type Impl = (...args: Array<unknown>) => unknown

type IsomorphicFn = Impl & {
  readonly client: (impl: Impl) => IsomorphicFn
  readonly server: (impl: Impl) => IsomorphicFn
}

function inBrowserEnvironment(): boolean {
  return 'window' in globalThis
}

function createIsomorphicFn(): IsomorphicFn {
  let clientImpl: Impl | undefined
  let serverImpl: Impl | undefined
  const run: Impl = (...args) => {
    let impl = serverImpl
    if (inBrowserEnvironment()) impl = clientImpl
    return impl?.(...args)
  }
  const fn: IsomorphicFn = Object.assign(run, {
    client: (impl: Impl): IsomorphicFn => {
      clientImpl = impl
      return fn
    },
    server: (impl: Impl): IsomorphicFn => {
      serverImpl = impl
      return fn
    },
  })
  return fn
}

vi.mock('@tanstack/react-start', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createIsomorphicFn,
}))
