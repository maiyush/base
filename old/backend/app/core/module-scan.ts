import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'

import { Env } from '#start/env'

/**
 * The scan of modules on disk that the bootstrap does before the container
 * exists: controllers (`controllers.ts`), DI pairs
 * (`di-registry.ts`) and the extensions' OpenAPI responses
 * (`openapi/response.ts`). A module, not a service, for the same reason as them.
 */

/** The bootstrap load log only comes out in development. */
export const isDevLog = Env.isDevelopment()

/** The single folder-scan utility the conventions use (controllers, services, extensions). */
export class ModuleScan {
  /**
   * The paths relative to `root` (recursive) that match `pattern`, sorted.
   * A missing root gives an empty list.
   *
   * `compare` is each caller's registration order, and it is not unified:
   * controllers and DI use `localeCompare`; OpenAPI uses the default `sort()`
   * (code unit). Swapping one for the other changes the order in which routes and
   * pairs are registered.
   */
  static readonly listModuleFiles = async (
    root: string,
    pattern: RegExp,
    compare?: (a: string, b: string) => number,
  ): Promise<string[]> => {
    if (!existsSync(root)) return []

    const files = await readdir(root, { recursive: true })
    return files
      .map(String)
      .filter((file) => pattern.test(file))
      .sort(compare)
  }

  /**
   * `import()` of a path known only at runtime. TypeScript types the
   * result as `any`; here it becomes the namespace with each export `unknown`, and
   * the caller narrows the export it reads.
   */
  static readonly importModule = async (
    path: string,
  ): Promise<ModuleNamespace> => {
    const module: unknown = await import(path)
    if (typeof module !== 'object' || module === null) return {}
    return { ...module }
  }
}

/** The namespace of an ES module: the value of each export is the class or function. */
export type ModuleNamespace = { [exportName: string]: unknown }
