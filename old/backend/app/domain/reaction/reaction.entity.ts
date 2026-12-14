import { type REACTION_TYPE } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'

export type ReactionType = ValueOf<typeof REACTION_TYPE>

export type ReactionProps = {
  readonly id: string
  /** Who reacted. */
  readonly user: string
  readonly type: ReactionType
}

/**
 * One user's reaction on a REACTION field of a row. The row keeps the ids of
 * its reactions; one per user, swapped by the row-field service. Thin on
 * purpose: the only rule of its own is how a second click is read.
 */
export class Reaction {
  private constructor(private readonly props: ReactionProps) {}

  /** No invariant: the type is checked by the validator, the id comes from the repository. */
  static create(input: ReactionProps): Reaction {
    return new Reaction({ ...input })
  }

  /** Rehydration by the repository. */
  static restore(props: ReactionProps): Reaction {
    return new Reaction({ ...props })
  }

  /**
   * The same type again takes the reaction back instead of replacing it: the
   * second click on "Like (1)" brings the count back to zero.
   */
  isTakenBackBy(type: ReactionType): boolean {
    return this.props.type === type
  }

  get id(): string {
    return this.props.id
  }

  snapshot(): Readonly<ReactionProps> {
    return { ...this.props }
  }
}
