import type {
  PasswordChannelPatch,
  PasswordChannelRecord,
} from './password-channel.repository'
import { PasswordChannelRepository } from './password-channel.repository'

/**
 * `PasswordChannelRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads and writes go through `structuredClone`, so a
 * spec never changes the "database" by reference.
 */
export class PasswordChannelMemoryRepository extends PasswordChannelRepository {
  private readonly rows = new Map<string, PasswordChannelRecord>()
  private sequence = 0
  private clock = 0

  async listVisibleTo(userId: string): Promise<PasswordChannelRecord[]> {
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.owner === userId || row.members.includes(userId) || !row.private,
      )
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map((row) => structuredClone(row))
  }

  async findById(id: string): Promise<PasswordChannelRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return structuredClone(row)
  }

  async create(data: {
    name: string
    description: string | null
    private: boolean
    owner: string
    members: string[]
  }): Promise<PasswordChannelRecord> {
    this.sequence += 1
    const at = this.tick()
    const row: PasswordChannelRecord = {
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
    patch: PasswordChannelPatch,
  ): Promise<PasswordChannelRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    Object.assign(row, structuredClone(patch), { updatedAt: this.tick() })
    return structuredClone(row)
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  /** A strictly increasing instant: two writes never share an `updatedAt`. */
  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock * 1000)
  }
}
