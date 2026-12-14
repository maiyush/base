import { EXTENSION_TYPE, ROLE, PLUGIN_KIND } from '@lowcodejs/shared'

import { z } from '#core/validator'
import type { ExtensionKey } from '#repositories/extension/extension.repository'

// The `manifest.json` of an extension, validated at boot before any
// `boot.ts` runs.
const SLUG_REGEX = /^[a-z0-9][a-z0-9-_]*$/

export const ManifestRequiresSchema = z
  .object({
    lowcodejs: z.string().max(64).optional(),
    extensions: z.array(z.string().max(255)).optional(),
  })
  .optional()

/**
 * Placement for PLUGIN.
 *
 * It can be:
 * - `{ slots: string[] }`: UI plugin injected into core placeholders
 * - `{ kind: 'row-access-guard' }`: plugin that intercepts core behavior
 *
 * Plugins with `kind` do not show up in UI slots but register a guard
 * contract in RowAccessGuardService.
 */
export const ManifestPlacementSchema = z
  .union([
    z.object({
      slots: z.array(z.string().min(1).max(255)).min(1),
    }),
    z.object({ kind: z.literal(PLUGIN_KIND.ROW_ACCESS_GUARD) }),
  ])
  .optional()

export const ManifestPermissionsSchema = z
  .object({
    view: z.array(z.enum(ROLE)).default([]),
  })
  .optional()

export const ManifestToolSchema = z
  .object({
    submenu: z.string().max(255).optional(),
  })
  .optional()

/**
 * The manifest of an extension, read from `manifest.json` at boot.
 *
 * `looseObject`: a manifest may bring keys this core version does not know
 * yet, and discarding them silently would make the extension lose
 * configuration when rewritten.
 */
export const ManifestSchema = z.looseObject({
  id: z.string().max(255).regex(SLUG_REGEX),
  type: z.enum(EXTENSION_TYPE),
  name: z.string().min(1).max(255),
  description: z.string().max(2048).nullable().optional(),
  version: z.string().min(1).max(64),
  author: z.string().max(255).nullable().optional(),
  icon: z.string().max(255).nullable().optional(),
  image: z.string().max(2048).nullable().optional(),
  placement: ManifestPlacementSchema,
  route: z.string().max(2048).nullable().optional(),
  configRoute: z.string().max(2048).nullable().optional(),
  tool: ManifestToolSchema,
  requires: ManifestRequiresSchema,
  permissions: ManifestPermissionsSchema,
})

export type ManifestInput = z.infer<typeof ManifestSchema>

export type LoadExtensionsResult = {
  readonly loaded: number
  readonly invalid: number
  readonly unavailable: number
}

/** Key that identifies an extension on disk and in the catalog. */
export type ExtensionReference = ExtensionKey

/**
 * What the `boot.ts` of an extension receives.
 *
 * Identity only: everything else the extension takes from the container with
 * `getInstanceByToken`. The boot runs in the kernel `onReady` — before an
 * HTTP server exists —, so what depends on the process being up (queue worker,
 * socket namespace) is **registered** here and **started** later, by
 * `ExtensionRuntimeContract`.
 */
export type ExtensionBootContext = {
  /** `<pkg>:<extensionId>`, derived from the disk. The plugin key in the core. */
  readonly pluginKey: string
}

export type ExtensionBoot = (
  context: ExtensionBootContext,
) => void | Promise<void>

/**
 * Extension registry load at boot: scans `app/extensions/`, validates each
 * `manifest.json` and registers it in the catalog (`ExtensionRepository.register`).
 * Manifests that disappeared from disk are marked as unavailable. It keeps a
 * contract: the I/O is the filesystem and the dynamic `import()` of `boot.ts`.
 * Reading the catalog is with `ExtensionRepository` (the key) and
 * `ExtensionStateService` (the catalog with the environment state).
 */
export abstract class ExtensionContract {
  abstract load(): Promise<LoadExtensionsResult>

  /**
   * Runs the `boot.ts` of each present extension, if any. It is the missing lifecycle
   * hook: without it, starting the queue worker of a tool, opening the
   * socket namespace of another and registering the guard of a plugin were three
   * blocks written by hand in `bin/server.ts` and in the load hook — the core
   * naming extension by extension, which made none of them removable.
   *
   * Same mechanism as `loadControllers`: filesystem scan and dynamic
   * `import()`, without a manual list.
   *
   * Runs in `onReady`, not in `bin/server.ts`: this way it also applies in the e2e
   * suite and in any process that starts the kernel. The registration of the
   * row-access guard happened in the constructor of a core service precisely because of
   * that — and that was what forced the core to import the extension.
   */
  abstract boot(): Promise<number>
}
