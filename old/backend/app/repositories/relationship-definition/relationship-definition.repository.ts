import { type RelationshipSide } from '@lowcodejs/shared'
import type {
  RelationshipDefinition as RelationshipDefinitionRecord,
  RelationshipEndpoint,
} from '@lowcodejs/shared'

import type {
  RelationshipDefinitionCreateInput,
  RelationshipOnDelete,
} from '#domain/relationship-definition/relationship-definition.entity'
import { RelationshipDefinition } from '#domain/relationship-definition/relationship-definition.entity'

/** A definition as a service asks for it: the id comes from the repository. */
export type RelationshipDefinitionInput = Omit<
  RelationshipDefinitionCreateInput,
  'id'
>

/** The ends and the policy the source field configuration writes back. */
export type RelationshipDefinitionEnds = {
  readonly onDelete: RelationshipOnDelete
  readonly source: RelationshipEndpoint
  readonly target: RelationshipEndpoint
}

/**
 * The relationship definitions of the current workspace (`domain.md` §5).
 * Writing paths take the `RelationshipDefinition` entity and answer the
 * stored document; the reads the services use (builder, deletion, FK,
 * materialization, row listing) answer the stored shape
 * (`RelationshipDefinitionRecord`) straight from the query.
 *
 * "Active" is `trashed` not `true`, and not `trashed: false`: an old
 * document may not have the field.
 */
export abstract class RelationshipDefinitionRepository {
  /** A fresh id for `RelationshipDefinition.create`. */
  abstract nextId(): string

  abstract findActiveById(id: string): Promise<RelationshipDefinition | null>

  /** The live definition as stored, for the services that take it. */
  abstract findActiveDocument(
    id: string,
  ): Promise<RelationshipDefinitionRecord | null>

  /** The live definition of a source field: one at most (unique index). */
  abstract findActiveBySourceField(
    fieldId: string,
  ): Promise<RelationshipDefinitionRecord | null>

  /** Every live definition, for the boot sync of the Postgres pivots. */
  abstract listActive(): Promise<RelationshipDefinitionRecord[]>

  /** The live definitions with one of the ends on the table. */
  abstract listTouchingTable(
    tableId: string,
  ): Promise<RelationshipDefinitionRecord[]>

  /** Is there a live definition with one of the ends on the table? Counts. */
  abstract hasTouchingTable(tableId: string): Promise<boolean>

  /** Inserts the definition and answers it as stored. */
  abstract create(
    definition: RelationshipDefinition,
  ): Promise<RelationshipDefinitionRecord>

  /**
   * Writes the name, the ends and the policy, and answers the stored
   * document; `null` when it was removed in between.
   */
  abstract save(
    definition: RelationshipDefinition,
  ): Promise<RelationshipDefinitionRecord | null>

  /** Rewrites the ends and the policy the source field configuration sets. */
  abstract configureEnds(
    id: string,
    ends: RelationshipDefinitionEnds,
  ): Promise<void>

  /**
   * The table slug on the `side` end of every definition (trashed included)
   * that points at the table: the routes match a definition by slug.
   */
  abstract repointTableSlug(
    side: RelationshipSide,
    tableId: string,
    slug: string,
  ): Promise<void>

  /** To the trash: the routes and the services stop seeing it. */
  abstract trash(id: string, at: Date): Promise<void>

  /**
   * Removes the document for good. Only for undoing a creation that failed
   * halfway (Mongo has no transaction, DECISIONS #69): a definition someone
   * used goes to the trash.
   */
  abstract delete(id: string): Promise<void>

  /**
   * Creates the definition a service composes (the source field
   * materialization), with a fresh id.
   */
  async define(
    input: RelationshipDefinitionInput,
  ): Promise<RelationshipDefinitionRecord> {
    return this.create(
      RelationshipDefinition.create({ ...input, id: this.nextId() }),
    )
  }
}
