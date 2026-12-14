import type { Extension as ExtensionRecord } from '@lowcodejs/shared'

import type { ExtensionManifest } from '#domain/extension/extension.entity'
import { Extension } from '#domain/extension/extension.entity'

export type { ExtensionManifest } from '#domain/extension/extension.entity'

/** The key of an extension on disk and in the catalog. */
export type ExtensionKey = Readonly<
  Pick<ExtensionRecord, 'pkg' | 'type' | 'extensionId'>
>

/**
 * The filter of the catalog listings, always sorted as the screen shows them
 * (package, type, name). Each flag left out does not filter.
 */
export type ExtensionCatalogCriteria = {
  /** Only the extensions whose manifest is on disk. */
  readonly availableOnly?: boolean
  /** Leave the trash out. */
  readonly liveOnly?: boolean
}

/**
 * The extension catalog of the installation (`domain.md` §5). The loader is
 * its only writer: `register` and `markUnavailableExcept`. Writing paths take
 * and return the `Extension` entity; the listings return the response shape
 * (`ExtensionRecord`) straight from the query, before the workspace state is
 * merged on top (`ExtensionStateService`).
 */
export abstract class ExtensionRepository {
  /** A fresh id for `Extension.register`. */
  abstract nextId(): string

  abstract findLiveById(id: string): Promise<Extension | null>

  /** By key, trash included: the loader recognizes what it registered. */
  abstract findByKey(key: ExtensionKey): Promise<Extension | null>

  /** The live catalog entry of the key, as the response shape. */
  abstract findLiveByKey(key: ExtensionKey): Promise<ExtensionRecord | null>

  abstract listCatalog(
    criteria: ExtensionCatalogCriteria,
  ): Promise<ExtensionRecord[]>

  abstract create(extension: Extension): Promise<void>

  /**
   * Writes what a manifest refresh changes (metadata and `available`). The
   * operator fields of the catalog are the factory default, written once by
   * `create`.
   */
  abstract save(extension: Extension): Promise<void>

  /**
   * Every available extension not in `present` turns unavailable; none is
   * deleted, so `enabled` and the scope come back if the package reappears.
   * Returns how many changed.
   */
  abstract markUnavailableExcept(
    present: ReadonlyArray<ExtensionKey>,
  ): Promise<number>

  /**
   * Registers a manifest found on disk: a known extension takes the new
   * manifest without touching what the operator decided; a new one is born
   * by `Extension.register`.
   */
  async register(manifest: ExtensionManifest): Promise<void> {
    const known = await this.findByKey(manifest)
    if (known) {
      known.refreshManifest(manifest)
      await this.save(known)
      return
    }

    await this.create(Extension.register({ ...manifest, id: this.nextId() }))
  }
}
