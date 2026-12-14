import type { Extension as ExtensionRecord } from '@lowcodejs/shared'

import type { ExtensionProps } from '#domain/extension/extension.entity'
import { Extension } from '#domain/extension/extension.entity'

import type {
  ExtensionCatalogCriteria,
  ExtensionKey,
} from './extension.repository'
import { ExtensionRepository } from './extension.repository'

/**
 * `ExtensionRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference.
 */
export class ExtensionMemoryRepository extends ExtensionRepository {
  private readonly rows = new Map<string, ExtensionProps>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findLiveById(id: string): Promise<Extension | null> {
    const row = this.rows.get(id)
    if (!row || row.trashed) return null
    return Extension.restore(structuredClone(row))
  }

  async findByKey(key: ExtensionKey): Promise<Extension | null> {
    const row = this.byKey(key)
    if (!row) return null
    return Extension.restore(structuredClone(row))
  }

  async findLiveByKey(key: ExtensionKey): Promise<ExtensionRecord | null> {
    const row = this.byKey(key)
    if (!row || row.trashed) return null
    return this.toResponse(row)
  }

  async listCatalog(
    criteria: ExtensionCatalogCriteria,
  ): Promise<ExtensionRecord[]> {
    return [...this.rows.values()]
      .filter((row) => !criteria.availableOnly || row.available)
      .filter((row) => !criteria.liveOnly || !row.trashed)
      .sort(
        (a, b) =>
          a.pkg.localeCompare(b.pkg) ||
          a.type.localeCompare(b.type) ||
          a.name.localeCompare(b.name),
      )
      .map((row) => this.toResponse(row))
  }

  async create(extension: Extension): Promise<void> {
    this.clock += 1
    this.rows.set(extension.id, {
      ...structuredClone(extension.snapshot()),
      createdAt: new Date(this.clock),
    })
  }

  async save(extension: Extension): Promise<void> {
    const stored = this.rows.get(extension.id)
    if (!stored) return
    const next = structuredClone(extension.snapshot())
    this.clock += 1
    // What a manifest refresh changes; the operator fields stay as stored.
    this.rows.set(extension.id, {
      ...next,
      enabled: stored.enabled,
      tableScope: stored.tableScope,
      tableSettings: stored.tableSettings,
      trashed: stored.trashed,
      trashedAt: stored.trashedAt,
      createdAt: stored.createdAt,
      updatedAt: new Date(this.clock),
    })
  }

  async markUnavailableExcept(
    present: ReadonlyArray<ExtensionKey>,
  ): Promise<number> {
    let changed = 0
    for (const row of this.rows.values()) {
      if (!row.available) continue
      if (present.some((key) => this.sameKey(row, key))) continue
      row.available = false
      changed += 1
    }
    return changed
  }

  /** A catalog entry as the collection stores it, for arranging a spec. */
  seed(row: ExtensionProps): void {
    this.rows.set(row.id, structuredClone(row))
  }

  private byKey(key: ExtensionKey): ExtensionProps | undefined {
    return [...this.rows.values()].find((row) => this.sameKey(row, key))
  }

  private sameKey(row: ExtensionProps, key: ExtensionKey): boolean {
    return (
      row.pkg === key.pkg &&
      row.type === key.type &&
      row.extensionId === key.extensionId
    )
  }

  private toResponse(row: ExtensionProps): ExtensionRecord {
    const { id, createdAt, ...rest } = structuredClone(row)
    return { _id: id, ...rest, createdAt: createdAt ?? new Date(0) }
  }
}
