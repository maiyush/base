import type { ReactionProps } from '#domain/reaction/reaction.entity'
import { Reaction } from '#domain/reaction/reaction.entity'

import { ReactionRepository } from './reaction.repository'

/**
 * `ReactionRepository` over a `Map`, for the use-case unit specs (`domain.md`
 * §5.3). Writes and reads go through `structuredClone`, so a spec never
 * changes the "database" by reference.
 */
export class ReactionMemoryRepository extends ReactionRepository {
  private readonly rows = new Map<string, ReactionProps>()
  private sequence = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findActiveByUserAmong(
    ids: ReadonlyArray<string>,
    user: string,
  ): Promise<Reaction | null> {
    for (const id of ids) {
      const row = this.rows.get(id)
      if (row && row.user === user)
        return Reaction.restore(structuredClone(row))
    }
    return null
  }

  async create(reaction: Reaction): Promise<void> {
    this.rows.set(reaction.id, structuredClone(reaction.snapshot()))
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }
}
