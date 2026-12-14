export type ErrorLogProps = {
  readonly id: string
  readonly statusCode: number
  readonly message: string
  readonly cause: string | null
  readonly method: string
  readonly url: string
  /** The author of the failed request, by id. */
  readonly user: string | null
  readonly errors: unknown
  resolved: boolean
  resolvedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/**
 * An entry of the error history: an HTTP failure answered to a signed-in
 * user. It is born already redacted by the `LoggerService` (the write barrier
 * of `DECISIONS.md` #26) and the only thing that changes afterwards is whether
 * someone handled it. Thin on purpose: no invariant guards the resolution.
 */
export class ErrorLog {
  private constructor(private readonly props: ErrorLogProps) {}

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: ErrorLogProps): ErrorLog {
    return new ErrorLog({ ...props })
  }

  /** Someone handled the failure at `at`. Marking it again moves the instant. */
  resolve(at: Date): void {
    this.props.resolved = true
    this.props.resolvedAt = at
  }

  /** Back to the open list, without the instant it was resolved. */
  reopen(): void {
    this.props.resolved = false
    this.props.resolvedAt = null
  }

  get id(): string {
    return this.props.id
  }

  snapshot(): Readonly<ErrorLogProps> {
    return { ...this.props }
  }
}
