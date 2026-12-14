import type { Dropdown, Field as FieldRecord } from '@lowcodejs/shared'

import type { Field, FieldGroupRef } from '#domain/field/field.entity'

/**
 * The table, or the group, a route names: the field it reaches has to be one
 * of its fields. A field of another one is `null`, the same answer as a field
 * that does not exist — telling them apart would confirm the other one.
 */
export type FieldScope = {
  readonly fields: ReadonlyArray<Pick<FieldRecord, '_id'>>
}

/**
 * What a new field is born with, as each creator builds it (route, clone,
 * import, template, relationship mirror). The stored defaults fill the rest.
 */
export type FieldOpening = Readonly<Record<string, unknown>>

/** Where a relationship field points after a batch copy. */
export type FieldRelationshipTarget = {
  readonly table: NonNullable<FieldRecord['relationship']>['table']
  readonly field: NonNullable<FieldRecord['relationship']>['field']
  readonly order: NonNullable<FieldRecord['relationship']>['order']
}

/**
 * The field definitions of the current workspace (`domain.md` §5): the
 * columns of the low-code tables, not the values of their rows. The edits of
 * a route take the `Field` entity and write what its transitions changed;
 * the reads that carry no rule return the response shape (`FieldRecord`) straight
 * from the query. "Active" leaves the trash out.
 */
export abstract class FieldRepository {
  // ── Route (entity) ────────────────────────────────────────

  /**
   * The field `id` if it is one of the scope's fields; without
   * `includeTrashed` only a field out of the trash.
   */
  abstract findInScope(
    scope: FieldScope,
    id: string,
    options?: { readonly includeTrashed?: boolean },
  ): Promise<Field | null>

  /** The same lookup, as the detail answers it. */
  abstract detailInScope(
    scope: FieldScope,
    id: string,
    options?: { readonly includeTrashed?: boolean },
  ): Promise<FieldRecord | null>

  /**
   * Writes what the transitions of the field changed and returns it as a read
   * brings it, or `null` when the document is gone.
   */
  abstract save(field: Field): Promise<FieldRecord | null>

  // ── Writes by intention ───────────────────────────────────

  /** Inserts one field and returns it as a read brings it. */
  abstract open(opening: FieldOpening): Promise<FieldRecord>

  /** Inserts the fields at once, in the order given. */
  abstract openMany(
    openings: ReadonlyArray<FieldOpening>,
  ): Promise<FieldRecord[]>

  /** The field enters a group (the group field of a FIELD_GROUP). */
  abstract assignGroup(
    id: string,
    group: FieldGroupRef,
  ): Promise<FieldRecord | null>

  /**
   * Writes the `relationship` subdocument, and `multiple` when it comes: the
   * cardinality of a mirror field is decided by the relationship. The field
   * must exist: its absence is a defect and throws.
   */
  abstract setRelationship(
    id: string,
    relationship: FieldRecord['relationship'],
    options?: { readonly multiple?: boolean },
  ): Promise<void>

  /**
   * Points a relationship field at the copy of its pair: the whole
   * subdocument when `whole`, else only table, field and order.
   */
  abstract retargetRelationship(
    id: string,
    target: FieldRelationshipTarget,
    whole: boolean,
  ): Promise<FieldRecord | null>

  /** The relationship fields pointing at the table follow its new slug. */
  abstract followTableSlug(tableId: string, slug: string): Promise<void>

  /** Replaces the options of a DROPDOWN (a plugin keeps them in sync). */
  abstract writeDropdown(
    id: string,
    dropdown: ReadonlyArray<Dropdown>,
  ): Promise<FieldRecord | null>

  /**
   * Pushes one option, unless one with the same exact label is there: that
   * closes the race of two people creating the same option (`null`).
   */
  abstract addDropdownOption(
    id: string,
    option: Dropdown,
  ): Promise<FieldRecord | null>

  /**
   * Marks the field trashed, without the snapshot of the route (the
   * relationship deletion). The field must exist: its absence throws.
   */
  abstract markTrashed(id: string, at: Date): Promise<void>

  /** Deletes the field for good. */
  abstract delete(id: string): Promise<void>

  /** Deletes the fields of a purged table (or of a failed import). */
  abstract deleteMany(ids: ReadonlyArray<string>): Promise<void>

  // ── Reads (response shape) ────────────────────────────────

  /** The field out of the trash, or `null`. */
  abstract findActiveById(id: string): Promise<FieldRecord | null>

  /** Is the field marked `multiple`? Trash included; a missing one is not. */
  abstract isMultiple(id: string): Promise<boolean>

  /** Does the field hold a relationship subdocument? Trash included. */
  abstract hasRelationship(id: string): Promise<boolean>

  /** The ids of the live relationship fields pointing at the table. */
  abstract activeIdsPointingTo(tableId: string): Promise<string[]>
}
