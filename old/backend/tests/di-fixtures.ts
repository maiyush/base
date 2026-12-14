import { getInstanceByToken } from 'fastify-decorators'
import type { ServiceMock } from 'fastify-decorators/testing'
import { beforeAll } from 'vitest'

/**
 * A `configureServiceTest` mock (fastify-decorators, docs/Testing.md),
 * swapping the dependency through the contract **token** -- the same one the
 * `di-registry` uses in production.
 *
 * The lib types `useValue` as `Record<PropertyKey, unknown>`, and a class
 * instance does not fit that type without `as`. The `Proxy` is the adapter: typed as the
 * `Record` the lib asks for, it forwards each access (read and write) to the real value.
 */
export function provide<T extends object>(
  token: ServiceMock['provide'],
  useValue: T,
): ServiceMock {
  return {
    provide: token,
    useValue: new Proxy<Record<PropertyKey, unknown>>(
      {},
      {
        get: (_target, key) => Reflect.get(useValue, key),
        has: (_target, key) => Reflect.has(useValue, key),
        // The double's method runs with `this` = proxy: without this trap, the state
        // it writes (`this.consumed += 1`) would go to the empty target, and the
        // spec, which reads the double, would see nothing.
        set: (_target, key, value) => Reflect.set(useValue, key, value),
      },
    ),
  }
}

let registered: Promise<void> | null = null

/**
 * The same production registry (`di-registry`): pairs each contract with its
 * impl, and from there `getInstanceByToken(Contract)` and `configureServiceTest`
 * resolve the real graph, without a service built by hand with `new`.
 *
 * Called in the spec's `beforeAll`, and not in `setup.unit.ts`: the registry imports
 * every service, and whatever it loads before a spec's `vi.mock` stays
 * cached with the real dependency, and the mock does not take.
 */
export async function useContainer(): Promise<void> {
  if (!registered) {
    registered = (async (): Promise<void> => {
      const { DiRegistry } = await import('#core/di-registry')
      await DiRegistry.registerDependencies()
    })()
  }
  await registered
}

/**
 * The real graph's service, for a unit spec: registers the
 * `beforeAll(useContainer)` and returns a lazy getter, called inside the case.
 * Replaces the `let x; beforeAll(async () => { await useContainer(); x =
 * getInstanceByToken(...) })` pair the specs wrote.
 */
export function fromContainer<T>(
  token: Parameters<typeof getInstanceByToken<T>>[0],
): () => T {
  beforeAll(useContainer)
  return () => getInstanceByToken<T>(token)
}
