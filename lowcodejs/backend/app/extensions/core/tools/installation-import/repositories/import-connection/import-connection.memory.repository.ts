import type { ImportConnection } from '#extensions/core/tools/installation-import/ir.types'

import type {
  ImportConnectionSummary,
  ImportConnectionWrite,
} from './import-connection.repository'
import { ImportConnectionRepository } from './import-connection.repository'

/**
 * `ImportConnectionRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads and writes go through `structuredClone`, so a
 * spec never changes the "database" by reference.
 */
export class ImportConnectionMemoryRepository extends ImportConnectionRepository {
  private readonly rows = new Map<string, ImportConnection>()
  private sequence = 0
  private clock = 0

  async listOwnedForDatabase(
    owner: string,
    systemDatabase: string,
  ): Promise<ImportConnection[]> {
    return this.live(owner)
      .filter((row) => row.systemDatabase === systemDatabase)
      .map((row) => structuredClone(row))
  }

  async create(
    data: ImportConnectionWrite & { systemDatabase: string; owner: string },
  ): Promise<ImportConnectionSummary> {
    this.sequence += 1
    const row: ImportConnection = {
      _id: this.sequence.toString(16).padStart(24, '0'),
      ...structuredClone(data),
      createdAt: this.tick(),
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
    this.rows.set(row._id, row)
    return this.summary(row)
  }

  async refresh(
    id: string,
    data: ImportConnectionWrite,
  ): Promise<ImportConnectionSummary | null> {
    const row = this.rows.get(id)
    if (!row) return null
    Object.assign(row, structuredClone(data), { updatedAt: this.tick() })
    return this.summary(row)
  }

  async listOwned(owner: string): Promise<ImportConnectionSummary[]> {
    return this.live(owner)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((row) => this.summary(row))
  }

  async findOwned(
    id: string,
    owner: string,
  ): Promise<ImportConnectionSummary | null> {
    const row = this.owned(id, owner)
    if (!row) return null
    return this.summary(row)
  }

  async findOwnedWithUrl(
    id: string,
    owner: string,
  ): Promise<ImportConnection | null> {
    const row = this.owned(id, owner)
    if (!row) return null
    return structuredClone(row)
  }

  private live(owner: string): ImportConnection[] {
    return [...this.rows.values()].filter(
      (row) => row.owner === owner && !row.trashed,
    )
  }

  private owned(id: string, owner: string): ImportConnection | undefined {
    return this.live(owner).find((row) => row._id === id)
  }

  /** The row without the credential, like every Mongo read but one. */
  private summary(row: ImportConnection): ImportConnectionSummary {
    const { url: _url, ...rest } = structuredClone(row)
    return rest
  }

  /** A strictly increasing instant: two writes never share a timestamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000)
  }
}
