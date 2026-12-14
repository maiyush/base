export type EvaluationProps = {
  readonly id: string
  /** Who rated. */
  readonly user: string
  /** The star rating; the validator bounds it (0 clears it). */
  readonly value: number
}

/**
 * One user's rating on an EVALUATION field of a row. The row keeps the ids
 * of its ratings; one per user, and a new rating always replaces the old one.
 * Thin on purpose: the record has no rule of its own (`domain.md` §1).
 */
export class Evaluation {
  private constructor(private readonly props: EvaluationProps) {}

  static create(input: EvaluationProps): Evaluation {
    return new Evaluation({ ...input })
  }

  /** Rehydration by the repository. */
  static restore(props: EvaluationProps): Evaluation {
    return new Evaluation({ ...props })
  }

  get id(): string {
    return this.props.id
  }

  snapshot(): Readonly<EvaluationProps> {
    return { ...this.props }
  }
}
