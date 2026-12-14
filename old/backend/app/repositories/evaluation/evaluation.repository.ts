import type { Evaluation } from '#domain/evaluation/evaluation.entity'

/**
 * The ratings of the current workspace (`domain.md` §5). The row keeps the
 * ids; this side only finds the actor's own, writes a new one and drops one.
 */
export abstract class EvaluationRepository {
  /** A fresh id for `Evaluation.create`. */
  abstract nextId(): string

  /**
   * The live rating of `user` among `ids`, the first one in that order (the
   * order the row keeps them in).
   */
  abstract findActiveByUserAmong(
    ids: ReadonlyArray<string>,
    user: string,
  ): Promise<Evaluation | null>

  abstract create(evaluation: Evaluation): Promise<void>

  /** Deletes for good: the row no longer points to it. */
  abstract delete(id: string): Promise<void>
}
