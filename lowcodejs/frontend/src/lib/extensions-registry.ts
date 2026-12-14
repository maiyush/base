import type { ComponentType } from 'react'

import type { JsonObject } from '@lowcodejs/shared'

export type ExtensionEntryType = 'plugins' | 'modules' | 'tools'

type ExtensionEntryModule = {
  default: ComponentType<JsonObject>
}

/**
 * Static map of every extension entry (plugins/modules/tools) built
 * at build time by Vite via `import.meta.glob`. Each value is a factory
 * that returns a Promise of the module (real lazy load).
 */
const entries = import.meta.glob<ExtensionEntryModule>(
  '../extensions/*/{plugins,modules,tools}/*/index.tsx',
)

function buildKey(pkg: string, type: ExtensionEntryType, id: string): string {
  return `../extensions/${pkg}/${type}/${id}/index.tsx`
}

/**
 * Loads the default component of an extension. Returns `null` when the matching
 * entry does not exist in the bundle (extension without frontend code or wrong
 * path).
 */
export async function loadExtensionEntry(
  pkg: string,
  type: ExtensionEntryType,
  id: string,
): Promise<ComponentType<JsonObject> | null> {
  const loader = entries[buildKey(pkg, type, id)]
  if (!loader) return null
  const mod = await loader()
  return mod.default
}

export function hasExtensionEntry(
  pkg: string,
  type: ExtensionEntryType,
  id: string,
): boolean {
  return buildKey(pkg, type, id) in entries
}

/**
 * The `pkg`/`id` extension (and of the `type`, when given) in a list of extensions.
 * It was the same `find` in the module, tool and dashboard routes.
 */
export function findExtension<
  T extends { pkg: string; extensionId: string; type: string },
>(
  extensions: ReadonlyArray<T>,
  pkg: string,
  id: string,
  type?: T['type'],
): T | undefined {
  return extensions.find(
    (extension) =>
      extension.pkg === pkg &&
      extension.extensionId === id &&
      (type === undefined || extension.type === type),
  )
}
