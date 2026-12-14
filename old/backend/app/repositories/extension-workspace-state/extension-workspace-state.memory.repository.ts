import type {
  ExtensionWorkspaceState as ExtensionWorkspaceStateRecord,
  Merge,
} from '@lowcodejs/shared'

import type { ExtensionWorkspaceStateProps } from '#domain/extension-workspace-state/extension-workspace-state.entity'
import { ExtensionWorkspaceState } from '#domain/extension-workspace-state/extension-workspace-state.entity'

import { ExtensionWorkspaceStateRepository } from './extension-workspace-state.repository'

/** A stored decision: the plane plus what the collection keeps around it. */
type StoredState = Merge<
  ExtensionWorkspaceStateProps,
  { trashed: boolean; createdAt: Date }
>

/**
 * `ExtensionWorkspaceStateRepository` over a `Map` keyed by the catalog id,
 * for the use-case unit specs (`domain.md` §5.3): one workspace, as the
 * scoped collection is inside a request. Reads and writes go through
 * `structuredClone`.
 */
export class ExtensionWorkspaceStateMemoryRepository extends ExtensionWorkspaceStateRepository {
  private readonly rows = new Map<string, StoredState>()
  private clock = 0

  async save(state: ExtensionWorkspaceState): Promise<void> {
    const stored = this.rows.get(state.extension)
    this.clock += 1
    this.rows.set(state.extension, {
      ...structuredClone(state.snapshot()),
      trashed: stored?.trashed ?? false,
      createdAt: stored?.createdAt ?? new Date(this.clock),
    })
  }

  async forgetTable(tableId: string): Promise<void> {
    for (const [extension, row] of this.rows) {
      const state = ExtensionWorkspaceState.restore(structuredClone(row))
      state.forgetTable(tableId)
      this.rows.set(extension, { ...row, ...state.snapshot() })
    }
  }

  protected async listLive(
    extensionIds: ReadonlyArray<string>,
  ): Promise<ExtensionWorkspaceStateRecord[]> {
    return [...this.rows.values()]
      .filter((row) => extensionIds.includes(row.extension) && !row.trashed)
      .map((row) => {
        const { extension, enabled, tableScope, tableSettings, createdAt } =
          structuredClone(row)
        return {
          _id: extension,
          extension,
          enabled,
          tableScope,
          tableSettings,
          createdAt,
          updatedAt: null,
          trashedAt: null,
          trashed: false,
        }
      })
  }

  protected async findStored(
    extensionId: string,
  ): Promise<ExtensionWorkspaceState | null> {
    const row = this.rows.get(extensionId)
    if (!row) return null
    const { trashed: _trashed, createdAt: _createdAt, ...props } = row
    return ExtensionWorkspaceState.restore(structuredClone(props))
  }
}
