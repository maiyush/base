import type { EvaluationProps } from '#domain/evaluation/evaluation.entity'
import { Evaluation } from '#domain/evaluation/evaluation.entity'

import { EvaluationRepository } from './evaluation.repository'

/**
 * `EvaluationRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Writes and reads go through `structuredClone`, so a
 * spec never changes the "database" by reference.
 */
export class EvaluationMemoryRepository extends EvaluationRepository {
  private readonly rows = new Map<string, EvaluationProps>()
  private sequence = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findActiveByUserAmong(
    ids: ReadonlyArray<string>,
    user: string,
  ): Promise<Evaluation | null> {
    for (const id of ids) {
      const row = this.rows.get(id)
      if (row && row.user === user)
        return Evaluation.restore(structuredClone(row))
    }
    return null
  }

  async create(evaluation: Evaluation): Promise<void> {
    this.rows.set(evaluation.id, structuredClone(evaluation.snapshot()))
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }
}
