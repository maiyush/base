import type {
  PasswordEntryPatch,
  PasswordEntryRecord,
} from './password-entry.repository'
import { PasswordEntryRepository } from './password-entry.repository'

/**
 * `PasswordEntryRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads and writes go through `structuredClone`, so a
 * spec never changes the "database" by reference.
 */
export class PasswordEntryMemoryRepository extends PasswordEntryRepository {
  private readonly rows = new Map<string, PasswordEntryRecord>()
  private sequence = 0
  private clock = 0

  async countByChannel(channelId: string): Promise<number> {
    return this.inChannel(channelId).length
  }

  async listByChannel(channelId: string): Promise<PasswordEntryRecord[]> {
    return this.inChannel(channelId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map((row) => structuredClone(row))
  }

  async findInChannel(
    id: string,
    channelId: string,
  ): Promise<PasswordEntryRecord | null> {
    const row = this.rows.get(id)
    if (!row || row.channel !== channelId) return null
    return structuredClone(row)
  }

  async create(data: {
    channel: string
    title: string
    username: string | null
    url: string | null
    secret: string
    notes: string | null
    author: string
  }): Promise<PasswordEntryRecord> {
    this.sequence += 1
    const at = this.tick()
    const row: PasswordEntryRecord = {
      _id: this.sequence.toString(16).padStart(24, '0'),
      ...structuredClone(data),
      createdAt: at,
      updatedAt: at,
    }
    this.rows.set(row._id, row)
    return structuredClone(row)
  }

  async update(
    id: string,
    patch: PasswordEntryPatch,
  ): Promise<PasswordEntryRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    Object.assign(row, structuredClone(patch), { updatedAt: this.tick() })
    return structuredClone(row)
  }

  async deleteInChannel(id: string, channelId: string): Promise<boolean> {
    const row = this.rows.get(id)
    if (!row || row.channel !== channelId) return false
    this.rows.delete(id)
    return true
  }

  async deleteByChannel(channelId: string): Promise<void> {
    for (const row of this.inChannel(channelId)) this.rows.delete(row._id)
  }

  private inChannel(channelId: string): PasswordEntryRecord[] {
    return [...this.rows.values()].filter((row) => row.channel === channelId)
  }

  /** A strictly increasing instant: two writes never share an `updatedAt`. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000)
  }
}
