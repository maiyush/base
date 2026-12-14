import { EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import type { Extension, RowGuardSettings } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { ExtensionCatalogCriteria } from '#repositories/extension/extension.repository'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'

/**
 * The minimum to decide whether the extension is in effect. Structural on purpose:
 * the callers have sometimes the already serialized `Extension`, sometimes the raw
 * driver document.
 */
export type ExtensionActivation = {
  enabled?: boolean
  available?: boolean
}

/**
 * The catalog with the environment state applied.
 *
 * The catalog belongs to the installation; the loader scans the disk and every environment sees the
 * same extensions, with the same version and the same manifest. Turning on/off,
 * choosing tables and configuring settings do **not** belong to the installation: the ids
 * they keep are of `Table`, which is scoped, and one customer's decision is not
 * another's. Whoever reads extensions asks for the catalog already resolved here; whoever writes
 * changes `ExtensionWorkspaceState` and writes through its repository. No path
 * writes `enabled`/`tableScope`/`tableSettings` to the `Extension` collection.
 *
 * No contract (`backend-fastify.md` §3): it has no I/O of its own, the reads
 * go through the repositories and the table contract it is built with.
 */
@Service()
export default class ExtensionStateService {
  constructor(
    private readonly extensions: ExtensionRepository,
    private readonly states: ExtensionWorkspaceStateRepository,
    private readonly tables: TableRepository,
  ) {}

  /**
   * Is the extension in effect? Active is `enabled` **and** `available`: `enabled` is the
   * operator's decision, `available` is the catalog saying the code exists
   * on disk.
   *
   * The question was written in 4 places and the fourth already diverged: the row
   * guard (`row-access-guard.service.ts`) only tested `enabled`, so a plugin
   * marked unavailable kept being consulted on the read path.
   */
  isActive(extension: ExtensionActivation | null | undefined): boolean {
    if (!extension) return false
    return extension.enabled === true && extension.available === true
  }

  /** The catalog with the environment `enabled`/`tableScope`/`tableSettings`. */
  async merge(extensions: Extension[]): Promise<Extension[]> {
    const planes = await this.states.planesOf(extensions)

    return extensions.map((extension) => ({
      ...extension,
      ...planes.get(extension._id),
    }))
  }

  /** One catalog entry with the environment state applied. */
  async mergeOne(extension: Extension): Promise<Extension> {
    const [merged] = await this.merge([extension])
    // `merge` returns one extension for each one it receives.
    if (!merged) throw new Error('merge sem a extensao pedida')
    return merged
  }

  /**
   * The table is in the extension scope, as the workspace wrote it: `all`, or
   * `specific` with its id. `none` (the factory default) covers no table. A
   * plugin that acts on a table through the API checks this, not only the
   * screen that hides the button (audit 2026-10-26, register-ip).
   */
  coversTable(extension: Extension, tableId: string): boolean {
    const scope = extension.tableScope
    if (scope.mode === EXTENSION_TABLE_SCOPE_MODE.ALL) return true
    if (scope.mode !== EXTENSION_TABLE_SCOPE_MODE.SPECIFIC) return false
    return scope.tableIds.map(String).includes(tableId)
  }

  /**
   * The catalog matching `criteria`, in screen order (package, type, name),
   * with the environment state (`merge`) and without the deleted tables. It is the read
   * of `GET /extensions` and `/extensions/active`.
   */
  async listMerged(criteria: ExtensionCatalogCriteria): Promise<Extension[]> {
    return this.withoutRemovedTables(
      await this.merge(await this.extensions.listCatalog(criteria)),
    )
  }

  /**
   * The disk catalog (`available: true`, outside the trash) **already merged**
   * with the environment state.
   *
   * The merge is not a caller detail: `available` is a disk fact, but
   * `enabled` and `tableScope` are environment decisions, so filtering by them
   * in the query would read what the installation decided. That is why the cut stays with the
   * caller. It stays out of `withoutRemovedTables`: the row guard reads the state
   * on every record read, and a deleted table id changes no decision
   * there.
   */
  async listAvailable(): Promise<Extension[]> {
    return this.merge(
      await this.extensions.listCatalog({
        availableOnly: true,
        liveOnly: true,
      }),
    )
  }

  /**
   * The extensions without the table ids that no longer exist (scope and keys of
   * `tableSettings`). A table in the trash stays — it can be restored.
   *
   * The `table.removed` subscriber (`extension-table-cleanup/`) covers what
   * is deleted from now on, and migration 74 cleans what was already
   * stored; the screen reads go through here so as not to depend only on the
   * two. Without it the Workshop counted "1 tabela selecionada" of a dead table and
   * the Row Access Control listed the raw id.
   */
  private async withoutRemovedTables(
    extensions: Extension[],
  ): Promise<Extension[]> {
    const referenced: string[] = []
    for (const extension of extensions) {
      referenced.push(...(extension.tableScope?.tableIds ?? []).map(String))
      referenced.push(...Object.keys(extension.tableSettings ?? {}))
    }
    if (referenced.length === 0) return extensions

    const existing = await this.tables.existingIds(referenced)

    return extensions.map((extension) => {
      const tableSettings: Record<string, RowGuardSettings> = {}
      for (const [tableId, settings] of Object.entries(
        extension.tableSettings ?? {},
      )) {
        if (existing.has(tableId)) tableSettings[tableId] = settings
      }
      // A legacy document without scope: the factory default, no table.
      const tableScope = extension.tableScope ?? {
        mode: EXTENSION_TABLE_SCOPE_MODE.NONE,
        tableIds: [],
      }
      return {
        ...extension,
        tableScope: {
          ...tableScope,
          tableIds: tableScope.tableIds.filter((id) =>
            existing.has(String(id)),
          ),
        },
        tableSettings,
      }
    })
  }
}
