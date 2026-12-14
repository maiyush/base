import { left, right, RELATIONSHIP_REFUSAL } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  JsonObject,
  RelationshipLinkRefusal,
} from '@lowcodejs/shared'

export type RelationshipLinkProps = {
  readonly id: string
  readonly relationshipId: string
  readonly sourceId: string
  readonly targetId: string
  readonly order: number
  readonly metadata: JsonObject | null
}

/** What a new link is born with. */
export type RelationshipLinkCreateInput = {
  readonly id: string
  readonly relationshipId: string
  readonly sourceId: string
  readonly targetId: string
  readonly order: number
  readonly metadata?: JsonObject | null
}

/** One side of a new link, as the rules read it. */
export type RelationshipLinkEnd = Pick<Field, 'multiple'> & {
  readonly relationship?: { readonly max?: number | null } | null
}

/** A link a record asks for, with both sides. */
export type RelationshipLinkRequest = {
  readonly sourceId: string
  readonly targetId: string
  readonly source: RelationshipLinkEnd
  readonly target: RelationshipLinkEnd
}

/** What the other links of the definition say about a new one. */
export type RelationshipLinkUsage = {
  /** The same pair is already linked. */
  readonly duplicate: boolean
  /** Links the source record is already in. */
  readonly sourceUsed: number
  /** Links the target record is already in. */
  readonly targetUsed: number
}

/**
 * One N:N link: a row of the pivot between two records of a definition. What
 * a link refuses (itself, a duplicate, the limits of each side) depends on the
 * other links of the definition: the repository counts them
 * (`RelationshipLinkUsage`) and `allows` decides before the link is born.
 * 1:1 and 1:N have no link: they live in the FK of the owning row.
 */
export class RelationshipLink {
  private constructor(private readonly props: RelationshipLinkProps) {}

  static create(input: RelationshipLinkCreateInput): RelationshipLink {
    return new RelationshipLink({
      id: input.id,
      relationshipId: input.relationshipId,
      sourceId: input.sourceId,
      targetId: input.targetId,
      order: input.order,
      metadata: input.metadata ?? null,
    })
  }

  /**
   * Whether the link may be born, in the order the refusals are checked: the
   * record with itself (§4.5), the same pair twice, a single side already
   * linked, and the numeric max of a multiple side.
   */
  static allows(
    request: RelationshipLinkRequest,
    usage: RelationshipLinkUsage,
  ): Either<RelationshipLinkRefusal, true> {
    if (request.sourceId === request.targetId)
      return left(RELATIONSHIP_REFUSAL.SELF_LINK)
    if (usage.duplicate) return left(RELATIONSHIP_REFUSAL.LINK_DUPLICATE)
    if (!request.source.multiple && usage.sourceUsed > 0)
      return left(RELATIONSHIP_REFUSAL.SOURCE_LIMIT)
    if (!request.target.multiple && usage.targetUsed > 0)
      return left(RELATIONSHIP_REFUSAL.TARGET_LIMIT)
    if (RelationshipLink.atMax(request.source, usage.sourceUsed))
      return left(RELATIONSHIP_REFUSAL.SOURCE_MAX)
    if (RelationshipLink.atMax(request.target, usage.targetUsed))
      return left(RELATIONSHIP_REFUSAL.TARGET_MAX)
    return right(true)
  }

  /** A multiple side with a numeric max that `used` already reached. */
  private static atMax(end: RelationshipLinkEnd, used: number): boolean {
    const max = end.relationship?.max
    if (!end.multiple || max === null || max === undefined) return false
    return used >= max
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: RelationshipLinkProps): RelationshipLink {
    return new RelationshipLink({ ...props })
  }

  get id(): string {
    return this.props.id
  }

  get relationshipId(): string {
    return this.props.relationshipId
  }

  snapshot(): Readonly<RelationshipLinkProps> {
    return { ...this.props }
  }
}
