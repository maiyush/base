import {
  type RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_SIDE,
  type RelationshipSide,
} from '@lowcodejs/shared'
import type { RelationshipEndpoint, ValueOf } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type { RelationshipDefinitionEndpointError } from './relationship-definition.errors'

export type RelationshipOnDelete = ValueOf<typeof RELATIONSHIP_ON_DELETE>

/** The table of one end, as the definition stores it. */
export type RelationshipEndpointTable = RelationshipEndpoint['table']

export type RelationshipDefinitionProps = {
  readonly id: string
  name: string
  source: RelationshipEndpoint
  target: RelationshipEndpoint
  onDelete: RelationshipOnDelete
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date
  readonly updatedAt: Date | null
}

/** What a new definition is born with. */
export type RelationshipDefinitionCreateInput = {
  readonly id: string
  /** Without one, the two labels: "A ↔ B". */
  readonly name?: string
  readonly source: RelationshipEndpoint
  readonly target: RelationshipEndpoint
  readonly onDelete: RelationshipOnDelete
  readonly createdAt: Date
}

/** What an edit may change; an omitted end keeps the stored one. */
export type RelationshipDefinitionChanges = {
  readonly name?: string
  readonly source?: RelationshipEndpoint
  readonly target?: RelationshipEndpoint
  readonly onDelete?: RelationshipOnDelete
}

/** What the edit means for the fields that carry the relationship. */
export type RelationshipDefinitionReconnection = {
  /** A table or a field of an end changed: the fields are bound again. */
  readonly endpointsChanged: boolean
  /** The delete policy the fields (and the Postgres FK) carry changed. */
  readonly onDeleteChanged: boolean
}

/**
 * A relationship between two tables: the source field, its mirror on the
 * target table, and what happens to the children when a record goes away.
 * The rules that tie a definition to the route table live here; persistence
 * is the `RelationshipDefinitionRepository`, and the cardinality comes from
 * the two fields (`RelationshipService`).
 */
export class RelationshipDefinition {
  private constructor(private readonly props: RelationshipDefinitionProps) {}

  static create(
    input: RelationshipDefinitionCreateInput,
  ): RelationshipDefinition {
    return new RelationshipDefinition({
      id: input.id,
      name: input.name ?? `${input.source.label} ↔ ${input.target.label}`,
      source: input.source,
      target: input.target,
      onDelete: input.onDelete,
      trashed: false,
      trashedAt: null,
      createdAt: input.createdAt,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: RelationshipDefinitionProps): RelationshipDefinition {
    return new RelationshipDefinition({ ...props })
  }

  /**
   * One of the ends has to be the route table: it is the one the table
   * middleware authorized. Without it, `CREATE_FIELD` on one table created a
   * relationship between two others.
   */
  ensureTouches(
    slug: string,
  ): Either<RelationshipDefinitionEndpointError, RelationshipDefinition> {
    if (!this.touches(this.props.source, this.props.target, slug))
      return left({ code: 'RELATIONSHIP_ENDPOINT_MISMATCH' })
    return right(this)
  }

  /**
   * The edit, checked over the state it leaves: `belongsToTable` is an OR
   * between the two ends, so poisoning one end passed while the other still
   * pointed at the route table.
   *
   * `onDeleteChanged` compares the asked policy as it comes: an edit that
   * does not name one also counts, and the fields are synced again.
   */
  reconnect(
    changes: RelationshipDefinitionChanges,
    slug: string,
  ): Either<
    RelationshipDefinitionEndpointError,
    RelationshipDefinitionReconnection
  > {
    const source = changes.source ?? this.props.source
    const target = changes.target ?? this.props.target
    if (!this.touches(source, target, slug))
      return left({ code: 'RELATIONSHIP_ENDPOINT_MISMATCH' })

    const endpointsChanged =
      source.field._id !== this.props.source.field._id ||
      target.field._id !== this.props.target.field._id ||
      source.table._id !== this.props.source.table._id ||
      target.table._id !== this.props.target.table._id
    const onDeleteChanged = changes.onDelete !== this.props.onDelete

    if (changes.name !== undefined) this.props.name = changes.name
    if (changes.onDelete !== undefined) this.props.onDelete = changes.onDelete
    this.props.source = source
    this.props.target = target

    return right({ endpointsChanged, onDeleteChanged })
  }

  /** Does one of the ends sit on the table of `slug`? */
  belongsToTable(slug: string): boolean {
    return (
      this.props.source.table.slug === slug ||
      this.props.target.table.slug === slug
    )
  }

  /**
   * Is `side` the end on the table of `slug`? `belongsToTable` is an OR: the
   * side asked for has to be the one whose table is the route table.
   */
  sideMatches(side: RelationshipSide, slug: string): boolean {
    return this.endOf(side).table.slug === slug
  }

  /** The end on the table of `slug`: source when both are (self relationship). */
  sideOf(slug: string): RelationshipSide {
    if (this.props.source.table.slug === slug) return RELATIONSHIP_SIDE.SOURCE
    return RELATIONSHIP_SIDE.TARGET
  }

  /**
   * The table at the other end from `slug`, the one the table middleware did
   * not authorize. A self relationship has none.
   */
  otherTableThan(slug: string): RelationshipEndpointTable | undefined {
    return [this.props.source.table, this.props.target.table].find(
      (table) => table.slug !== slug,
    )
  }

  /** The id of the table at the end opposite to `side`. */
  tableIdOppositeTo(side: RelationshipSide): string {
    const OPPOSITE = {
      [RELATIONSHIP_SIDE.SOURCE]: this.props.target.table._id,
      [RELATIONSHIP_SIDE.TARGET]: this.props.source.table._id,
    } as const satisfies Record<RelationshipSide, string>
    return OPPOSITE[side]
  }

  private endOf(side: RelationshipSide): RelationshipEndpoint {
    if (side === RELATIONSHIP_SIDE.SOURCE) return this.props.source
    return this.props.target
  }

  private touches(
    source: RelationshipEndpoint,
    target: RelationshipEndpoint,
    slug: string,
  ): boolean {
    return source.table.slug === slug || target.table.slug === slug
  }

  get id(): string {
    return this.props.id
  }

  get onDelete(): RelationshipOnDelete {
    return this.props.onDelete
  }

  snapshot(): Readonly<RelationshipDefinitionProps> {
    return { ...this.props }
  }
}
