import type { Reaction } from '#domain/reaction/reaction.entity'

/**
 * The reactions of the current workspace (`domain.md` §5). The row keeps the
 * ids; this side only finds the actor's own, writes a new one and drops one.
 */
export abstract class ReactionRepository {
  /** A fresh id for `Reaction.create`. */
  abstract nextId(): string

  /**
   * The live reaction of `user` among `ids`, the first one in that order (the
   * order the row keeps them in).
   */
  abstract findActiveByUserAmong(
    ids: ReadonlyArray<string>,
    user: string,
  ): Promise<Reaction | null>

  abstract create(reaction: Reaction): Promise<void>

  /** Deletes for good: the row no longer points to it. */
  abstract delete(id: string): Promise<void>
}
