import type { AiAccessProps } from '#domain/ai-access/ai-access.entity'
import { AiAccess } from '#domain/ai-access/ai-access.entity'

import type {
  AiAccessListItem,
  AiAccessOwnedCriteria,
} from './ai-access.repository'
import { AiAccessRepository } from './ai-access.repository'

/**
 * `AiAccessRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Every write and read goes through `structuredClone`, so a spec never
 * changes the "database" by reference. There is no workspace plane here: the
 * scope filter is the Mongo implementation's.
 */
export class AiAccessMemoryRepository extends AiAccessRepository {
  private readonly rows = new Map<string, AiAccessProps>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async create(access: AiAccess): Promise<void> {
    const at = this.tick()
    this.rows.set(access.id, {
      ...structuredClone(access.snapshot()),
      createdAt: at,
      updatedAt: at,
    })
  }

  async findActiveByTokenHash(tokenHash: string): Promise<AiAccess | null> {
    return this.entity(
      this.where((row) => row.tokenHash === tokenHash && !row.trashed)[0],
    )
  }

  async findOwned(criteria: AiAccessOwnedCriteria): Promise<AiAccess | null> {
    return this.entity(
      this.where(
        (row) =>
          row.id === criteria.id &&
          row.table === criteria.table &&
          row.user === criteria.user &&
          !row.trashed,
      )[0],
    )
  }

  async saveRevocation(access: AiAccess): Promise<boolean> {
    const state = access.snapshot()
    const row = this.rows.get(state.id)
    if (!row || row.trashed || row.revokedAt) return false
    if (row.table !== state.table || row.user !== state.user) return false
    this.rows.set(state.id, {
      ...row,
      revokedAt: structuredClone(state.revokedAt),
      updatedAt: this.tick(),
    })
    return true
  }

  async listOwnedByTable(
    table: string,
    user: string,
  ): Promise<AiAccessListItem[]> {
    return this.where(
      (row) => row.table === table && row.user === user && !row.trashed,
    )
      .sort(
        (a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
      )
      .map((row) => {
        const state = structuredClone(row)
        return {
          _id: state.id,
          label: state.label,
          tokenPrefix: state.tokenPrefix,
          expiresAt: state.expiresAt,
          revokedAt: state.revokedAt,
          lastUsedAt: state.lastUsedAt,
          usageCount: state.usageCount,
        }
      })
  }

  async recordUse(id: string, at: Date): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    this.rows.set(id, {
      ...row,
      lastUsedAt: new Date(at),
      usageCount: row.usageCount + 1,
      updatedAt: this.tick(),
    })
  }

  /** A strictly increasing clock: two writes never share a stamp. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }

  private where(predicate: (row: AiAccessProps) => boolean): AiAccessProps[] {
    return [...this.rows.values()].filter(predicate)
  }

  private entity(row: AiAccessProps | undefined): AiAccess | null {
    if (!row) return null
    return AiAccess.restore(structuredClone(row))
  }
}
