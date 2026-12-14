import type {
  Extension as ExtensionRecord,
  ExtensionWorkspaceState as ExtensionWorkspaceStateRecord,
} from '@lowcodejs/shared'

import type { Extension } from '#domain/extension/extension.entity'
import { ExtensionWorkspaceState } from '#domain/extension-workspace-state/extension-workspace-state.entity'

/** The part of an extension each workspace decides on its own. */
export type ExtensionPlane = Readonly<
  Pick<ExtensionRecord, 'enabled' | 'tableScope' | 'tableSettings'>
>

/**
 * What the current workspace decided about the extensions of the catalog
 * (`domain.md` §5). The collection is scoped: every method reads and writes
 * the request's workspace only. Without a stored decision, the state is the
 * catalog's factory default (`ExtensionWorkspaceState.of`), so the `core`
 * package stays on in a new workspace.
 */
export abstract class ExtensionWorkspaceStateRepository {
  /** Upsert by extension: the first decision of the workspace creates it. */
  abstract save(state: ExtensionWorkspaceState): Promise<void>

  /** The table is gone: out of the scope and the settings of every state. */
  abstract forgetTable(tableId: string): Promise<void>

  /** The live stored decisions about these catalog ids. */
  protected abstract listLive(
    extensionIds: ReadonlyArray<string>,
  ): Promise<ExtensionWorkspaceStateRecord[]>

  /** The stored decision about the catalog id, trash included. */
  protected abstract findStored(
    extensionId: string,
  ): Promise<ExtensionWorkspaceState | null>

  /**
   * The plane of each catalog extension in this workspace, by catalog id:
   * the live stored decision or, without one, the factory default.
   */
  async planesOf(
    catalog: ReadonlyArray<ExtensionRecord>,
  ): Promise<Map<string, ExtensionPlane>> {
    const planes = new Map<string, ExtensionPlane>()
    for (const extension of catalog) {
      planes.set(
        extension._id,
        this.planeOf(ExtensionWorkspaceState.of(extension._id, extension)),
      )
    }
    if (catalog.length === 0) return planes

    const stored = await this.listLive(
      catalog.map((extension) => extension._id),
    )
    for (const state of stored) {
      const key = String(state.extension)
      if (!planes.has(key)) continue
      planes.set(key, this.planeOf(ExtensionWorkspaceState.of(key, state)))
    }

    return planes
  }

  /**
   * The state to change for `extension`: the stored one (the trash does not
   * matter for a write, which upserts by extension) or its factory default.
   */
  async findFor(extension: Extension): Promise<ExtensionWorkspaceState> {
    const stored = await this.findStored(extension.id)
    if (stored) return stored
    return ExtensionWorkspaceState.of(extension.id, extension.factoryDefault)
  }

  private planeOf(state: ExtensionWorkspaceState): ExtensionPlane {
    const { enabled, tableScope, tableSettings } = state.snapshot()
    return { enabled, tableScope, tableSettings }
  }
}
