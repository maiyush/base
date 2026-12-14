import type { Permission as PermissionRecord } from '@lowcodejs/shared'

import type { Permission } from '#domain/permission/permission.entity'

import { PermissionRepository } from './permission.repository'

/**
 * `PermissionRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads hand out copies, so a spec never changes the
 * "database" by reference.
 */
export class PermissionMemoryRepository extends PermissionRepository {
  private readonly rows = new Map<string, PermissionRecord>()
  private sequence = 0

  async syncCatalog(permissions: ReadonlyArray<Permission>): Promise<void> {
    for (const permission of permissions) {
      const state = permission.snapshot()
      const current = [...this.rows.values()].find(
        (row) => row.slug === state.slug,
      )
      if (current) {
        current.name = state.name
        current.description = state.description
        continue
      }
      const id = this.nextId()
      this.rows.set(id, {
        _id: id,
        slug: state.slug,
        name: state.name,
        description: state.description,
        trashed: false,
        trashedAt: null,
        createdAt: new Date(0),
        updatedAt: null,
      })
    }
  }

  async listActive(): Promise<PermissionRecord[]> {
    return this.active()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((row) => structuredClone(row))
  }

  async activeIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>> {
    return new Set(
      this.active()
        .filter((row) => ids.includes(row._id))
        .map((row) => row._id),
    )
  }

  async slugsOfActive(ids: ReadonlyArray<string>): Promise<string[]> {
    return this.active()
      .filter((row) => ids.includes(row._id))
      .map((row) => row.slug)
  }

  async activeIdsBySlug(): Promise<Map<string, string>> {
    return new Map(this.active().map((row) => [row.slug, row._id]))
  }

  /** The permissions of these ids as a group response brings them, in order. */
  viewsOf(ids: ReadonlyArray<string>): PermissionRecord[] {
    return ids.flatMap((id) => {
      const row = this.rows.get(id)
      if (!row) return []
      return [structuredClone(row)]
    })
  }

  private nextId(): string {
    this.sequence += 1
    // Apart from the group ids of the memory group repository.
    return (0xa000 + this.sequence).toString(16).padStart(24, '0')
  }

  private active(): PermissionRecord[] {
    return [...this.rows.values()].filter((row) => !row.trashed)
  }
}
