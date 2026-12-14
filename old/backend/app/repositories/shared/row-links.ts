import type {
  Field,
  RelationshipDefinition,
  RelationshipSide,
  Row,
  Table,
  QueryFilter,
  RowFieldGroupItem,
  RowFieldItem,
  RowFormattableValue,
  RowWriteDocument,
  RowWriteValue,
} from '@lowcodejs/shared'
import { FieldRules } from '@lowcodejs/shared'
import {
  FIELD_TYPE,
  RELATIONSHIP_SIDE,
  RELATIONSHIP_STORAGE,
  RelationshipStorage,
  RowValues,
  TitleFields,
} from '@lowcodejs/shared'

import { logger } from '#core/logger'
import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import type { RelationshipLinkEnd } from '#domain/relationship-link/relationship-link.entity'
import type { FieldRepository } from '#repositories/field/field.repository'
import type { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import type { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { ObjectIds } from '#repositories/shared/object-id'
import type { RowCollection } from '#repositories/shared/row-collection'
import type { TableRepository } from '#repositories/table/table.repository'

/**
 * Minimal raw document to hydrate the path from the links: the hydrate
 * writes into it the REVERSE side list (`{ _id, <rotulo>: valor }` per child)
 * or PIVOT (ids), or `[]` when there is no link.
 */
export type RowLinkDoc = {
  _id: { toString(): string }
  [path: string]: unknown
}

/**
 * A RELATIONSHIP field of the write payload already split from the row, with the
 * desired id set (source of the link reconciliation).
 */
export type PendingRowLink = {
  readonly field: Field
  readonly ids: string[]
}

export type RowLinkExtract = {
  /**
   * The payload became a write document: OWNS_FK flattened into a single FK,
   * REVERSE/PIVOT out of the document (they became `pending`).
   */
  readonly data: RowWriteDocument
  readonly pending: PendingRowLink[]
}

/** What row links read from the database, outside the row's own table. */
export type RowLinkSources = {
  readonly definitions: Pick<
    RelationshipDefinitionRepository,
    'findActiveDocument'
  >
  readonly fields: Pick<FieldRepository, 'findActiveById'>
  readonly tables: Pick<TableRepository, 'activeDetail'>
  readonly links: Pick<
    RelationshipLinkRepository,
    'linkedIds' | 'linkedIdsByRecord' | 'owningIds' | 'replaceLinks'
  >
  /** The rows of another table (the FK owner), on the installation driver. */
  readonly rows: (
    table: Table,
  ) => Promise<Pick<RowCollection, 'find' | 'updateMany'>>
}

// The multiples of both endpoints, derived from the field itself (denormalized
// in `field.relationship`), in source/target order; feeds the owner without a database.
type EndpointMultiples = {
  sourceField: Pick<Field, 'multiple'>
  targetField: Pick<Field, 'multiple'>
}

/**
 * The links of a row's RELATIONSHIP fields, by storage
 * role: OWNS_FK on the row itself (the `RefLoader` populates), REVERSE on the
 * FK of the children of the other table and PIVOT on the N:N links. `RowRepository`
 * mechanism: hydrates between the read and the populate, splits from the payload and
 * persists on write, and translates the filter by link.
 */
export class RowLinks {
  constructor(private readonly sources: RowLinkSources) {}

  /**
   * Hydrates `doc[field.slug]` with the linked ones (PIVOT: link ids;
   * REVERSE: the children with `_id` and the label fields, since this side does not
   * go through populate). A field without `relationshipId` gets its path zeroed and
   * logged; it never serves the legacy embedded array.
   */
  async hydrate(fields: Field[], docs: RowLinkDoc[]): Promise<void> {
    const relationshipFields = this.relationshipFields(fields)
    if (relationshipFields.length === 0 || docs.length === 0) return

    for (const field of relationshipFields) {
      try {
        await this.hydrateField(field, docs)
      } catch (error) {
        logger.error(
          { err: error },
          `[row-links > hydrate][error] field=${field.slug} ` +
            `relationshipId=${String(field.relationship?.relationshipId)} ` +
            `side=${String(field.relationship?.side)} docs=${docs.length}:`,
        )
        throw error
      }
    }
  }

  private async hydrateField(field: Field, docs: RowLinkDoc[]): Promise<void> {
    // OWNS_FK: the single FK already lives on the row itself; the native populate resolves it.
    // Do not touch the path (overwriting would break the schema single cast).
    const role = RelationshipStorage.roleOfField(field)
    if (role === RELATIONSHIP_STORAGE.OWNS_FK) return

    const relationshipId = field.relationship?.relationshipId

    // The links are the ONLY source of truth. A field without relationshipId was not
    // materialized: zero the path and log loudly.
    if (!relationshipId) {
      for (const doc of docs) doc[field.slug] = []
      logger.warn(
        `[row-links] campo "${field.slug}" sem relationshipId: rode "sh scripts/migrate.sh"`,
      )
      return
    }

    const definition =
      await this.sources.definitions.findActiveDocument(relationshipId)
    if (!definition) {
      for (const doc of docs) doc[field.slug] = []
      logger.warn(
        `[row-links] definition ${relationshipId} nao encontrada para o campo "${field.slug}"`,
      )
      return
    }

    // REVERSE: nothing is stored on this side; resolves with 1 reverse query on the
    // owner collection (FK == myId), grouped per page.
    if (role === RELATIONSHIP_STORAGE.REVERSE) {
      await this.hydrateReverse(field, definition, docs)
      return
    }

    // PIVOT (and legacy fallback without role): 1 links query for the whole
    // page, grouped per record.
    const byRecord = await this.sources.links.linkedIdsByRecord(
      definition._id,
      this.sideOf(definition, field),
      docs.map((doc) => doc._id.toString()),
    )
    for (const doc of docs) {
      // Always projects, even empty (a removed link must NOT reappear).
      doc[field.slug] = byRecord.get(doc._id.toString()) ?? []
    }
  }

  /**
   * Batched REVERSE: reads the owner collection once per page and groups the
   * children by FK (== id of the record on this side). Always projects an array,
   * even empty.
   */
  private async hydrateReverse(
    field: Field,
    definition: RelationshipDefinition,
    docs: RowLinkDoc[],
  ): Promise<void> {
    const { sourceField, targetField } = this.endpointMultiples(field)
    const owner = RelationshipStorage.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    const table = owner && (await this.ownerTable(owner.tableId))
    if (!owner || !table) {
      for (const doc of docs) doc[field.slug] = []
      return
    }
    const collection = await this.sources.rows(table)

    // The direct side (OWNS_FK) arrives populated by the `RefLoader`; this side does not
    // go through it (transient path). Reads the label fields in the same round trip.
    const labelSlugs = this.reverseLabelSlugs(field, table, owner.fieldSlug)
    // `trashed` goes along for the nested projection (`row-nested-projection`)
    // to drop the child that is in the trash, as it already does with the direct side.
    const itemSlugs = [...labelSlugs, 'trashed']
    const projection: Record<string, 1> = { _id: 1, [owner.fieldSlug]: 1 }
    for (const slug of itemSlugs) projection[slug] = 1

    // Ids as text: the collection converts by the path type (ObjectId on
    // Mongo, text on Postgres).
    const parentIds = docs.map((doc) => doc._id.toString())
    const children = await collection
      .find({ [owner.fieldSlug]: { $in: parentIds } }, { projection })
      .toArray()

    const byParent = new Map<string, Array<Record<string, unknown>>>()
    for (const child of children) {
      const parentId = ObjectIds.idOfOrNull(child[owner.fieldSlug])
      if (parentId === null) continue
      const item: Record<string, unknown> = { _id: String(child['_id']) }
      for (const slug of itemSlugs) {
        if (slug in child) item[slug] = child[slug]
      }
      this.dropGroupPasswords(item, table)
      const current = byParent.get(parentId) ?? []
      current.push(item)
      byParent.set(parentId, current)
    }

    for (const doc of docs) {
      doc[field.slug] = byParent.get(doc._id.toString()) ?? []
    }
  }

  /**
   * The owner table fields that label the child on the REVERSE side: the
   * `relationship.field` of the field itself, the table title and the root of each
   * `labelParts` of the composite label. Only live fields, never a password or the FK.
   */
  private reverseLabelSlugs(
    field: Field,
    table: Table,
    fkSlug: string,
  ): string[] {
    const fields = table.fields ?? []
    const candidates: string[] = []

    const configured = field.relationship?.field?.slug
    if (configured) candidates.push(configured)

    const title = TitleFields.of(table)
    if (title) candidates.push(title.slug)

    for (const part of field.relationship?.labelParts ?? []) {
      const root = part.path.split('.')[0]
      if (root) candidates.push(root)
    }

    const slugs: string[] = []
    for (const slug of candidates) {
      if (slug === fkSlug || slugs.includes(slug)) continue
      const found = fields.find(
        (item) => item.slug === slug && item.trashed !== true,
      )
      if (!found || FieldRules.isPasswordField(found)) continue
      slugs.push(slug)
    }
    return slugs
  }

  /**
   * A label root can be a FIELD_GROUP: its items came with the bcrypt hash of
   * a password subfield, which the referencing table's readers got whole.
   */
  private dropGroupPasswords(
    item: Record<string, unknown>,
    table: Table,
  ): void {
    for (const field of table.fields ?? []) {
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const groupItems = item[field.slug]
      if (!Array.isArray(groupItems)) continue

      const groupSlug = field.group?.slug ?? field.slug
      const group = table.groups?.find((entry) => entry.slug === groupSlug)
      for (const subfield of group?.fields ?? []) {
        if (!FieldRules.isPasswordField(subfield)) continue
        const items: unknown[] = groupItems
        for (const groupItem of items) {
          if (typeof groupItem === 'object' && groupItem !== null)
            Reflect.deleteProperty(groupItem, subfield.slug)
        }
      }
    }
  }

  /**
   * Splits the RELATIONSHIP fields from the write document by role: OWNS_FK
   * stays in the document as a single FK (native write); REVERSE/PIVOT become
   * `pending`. The payload comes in with ids in an array; the FK comes out already flattened.
   */
  extract(fields: Field[], data: RowWriteDocument): RowLinkExtract {
    const pending: PendingRowLink[] = []
    const cleaned: RowWriteDocument = { ...data }

    for (const field of this.relationshipFields(fields)) {
      if (!(field.slug in cleaned)) continue
      const ids = this.toIds(cleaned[field.slug])

      if (
        RelationshipStorage.roleOfField(field) === RELATIONSHIP_STORAGE.OWNS_FK
      ) {
        cleaned[field.slug] = ids[0] ?? null
        continue
      }

      // REVERSE/PIVOT: leaves the payload and becomes pending (persisted by role
      // after the row has an _id).
      delete cleaned[field.slug]
      pending.push({ field, ids })
    }

    return { data: cleaned, pending }
  }

  /**
   * Read-compat: the frontend always consumes `row[slug]` as an array. OWNS_FK
   * stores a single FK (the populate returns a single object), so it wraps it in an
   * array (`[]` when empty). REVERSE/PIVOT already arrive as an array from hydrate.
   */
  normalizeReadProjection(fields: Field[], row: Row): void {
    for (const field of this.relationshipFields(fields)) {
      if (
        RelationshipStorage.roleOfField(field) !== RELATIONSHIP_STORAGE.OWNS_FK
      )
        continue

      const value = row[field.slug]
      if (value === null || value === undefined) {
        row[field.slug] = []
        continue
      }
      if (Array.isArray(value)) continue
      // Single FK: becomes a one-item list. The RELATIONSHIP path only carries
      // an id or a populated row; the rest comes out as an empty list.
      if (typeof value === 'string') row[field.slug] = [value]
      else if (value instanceof Date) row[field.slug] = []
      else if (RowValues.isRowDocument(value)) row[field.slug] = [value]
      else row[field.slug] = []
    }
  }

  /**
   * Filter by link: translates `otherIds` (selected ids) into a query
   * fragment by role. OWNS_FK -> `null` (the caller filters `{[slug]:{$in}}`,
   * FK on the row); REVERSE -> `{ _id: { $in } }` through the owner collection;
   * PIVOT/legacy -> `{ _id: { $in } }` through the links on the opposite end.
   */
  async filter(field: Field, otherIds: string[]): Promise<QueryFilter | null> {
    const role = RelationshipStorage.roleOfField(field)
    if (role === RELATIONSHIP_STORAGE.OWNS_FK) return null
    if (role === RELATIONSHIP_STORAGE.REVERSE)
      return this.reverseFilter(field, otherIds)
    return this.pivotFilter(field, otherIds)
  }

  /**
   * "Vazio" by link: the rows without any link. OWNS_FK -> `null` (the caller
   * filters the empty FK on the row); REVERSE -> `{ _id: { $nin } }` of the
   * parents some live child points to; PIVOT -> `{ _id: { $nin } }` of the ids
   * with a link on this side. `null` when the definition does not resolve.
   */
  async emptyFilter(field: Field): Promise<QueryFilter | null> {
    const role = RelationshipStorage.roleOfField(field)
    if (role === RELATIONSHIP_STORAGE.OWNS_FK) return null
    const relationshipId = field.relationship?.relationshipId
    if (!relationshipId) return null

    if (role === RELATIONSHIP_STORAGE.REVERSE) {
      const owner = await this.reverseOwner(field, relationshipId)
      if (!owner) return null
      const children = await owner.collection
        .find(
          { [owner.fieldSlug]: { $ne: null }, trashedAt: null },
          { projection: { _id: 1, [owner.fieldSlug]: 1 } },
        )
        .toArray()
      const parentIds = new Set<string>()
      for (const child of children) {
        const parentId = ObjectIds.idOfOrNull(child[owner.fieldSlug])
        if (parentId !== null) parentIds.add(parentId)
      }
      return { _id: { $nin: [...parentIds] } }
    }

    const side = field.relationship?.side
    if (!side) return null
    const linked = await this.sources.links.linkedIds(relationshipId, side)
    return { _id: { $nin: linked } }
  }

  /** The FK owner collection of a REVERSE field and the FK column. */
  private async reverseOwner(
    field: Field,
    relationshipId: string,
  ): Promise<{
    readonly collection: Pick<RowCollection, 'find' | 'updateMany'>
    readonly fieldSlug: string
  } | null> {
    const definition =
      await this.sources.definitions.findActiveDocument(relationshipId)
    if (!definition) return null
    const { sourceField, targetField } = this.endpointMultiples(field)
    const owner = RelationshipStorage.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    if (!owner) return null
    const collection = await this.ownerRows(owner.tableId)
    if (!collection) return null
    return { collection, fieldSlug: owner.fieldSlug }
  }

  /**
   * REVERSE: reads the selected children in the owner collection and returns their FKs
   * (== ids of the parents on this side). The owner and the FK column come from the definition:
   * the mirror's `relationship.field` is the **label** field, not the FK.
   */
  private async reverseFilter(
    field: Field,
    otherIds: string[],
  ): Promise<QueryFilter | null> {
    const relationshipId = field.relationship?.relationshipId
    if (!relationshipId) return null
    const none: QueryFilter = { _id: { $in: [] } }
    if (otherIds.length === 0) return none

    const owner = await this.reverseOwner(field, relationshipId)
    if (!owner) return none

    const children = await owner.collection
      .find(
        { _id: { $in: otherIds } },
        { projection: { _id: 1, [owner.fieldSlug]: 1 } },
      )
      .toArray()

    const parentIds: string[] = []
    for (const child of children) {
      const parentId = ObjectIds.idOfOrNull(child[owner.fieldSlug])
      if (parentId !== null && !parentIds.includes(parentId))
        parentIds.push(parentId)
    }
    return { _id: { $in: parentIds } }
  }

  /**
   * PIVOT: the ids on this side whose links touch any of the selected ones.
   * Without relationshipId/side (legacy), falls to the caller.
   */
  private async pivotFilter(
    field: Field,
    otherIds: string[],
  ): Promise<QueryFilter | null> {
    const relationshipId = field.relationship?.relationshipId
    const side = field.relationship?.side
    if (!relationshipId || !side) return null
    if (otherIds.length === 0) return { _id: { $in: [] } }

    const ids = await this.sources.links.owningIds(
      relationshipId,
      side,
      otherIds,
    )
    return { _id: { $in: ids } }
  }

  /**
   * Persists (reconciles) the links of a record. Throws
   * `WriteRefusalError` (`RELATIONSHIP_LINK`) when cardinality or
   * uniqueness is violated: it runs inside the write unit of work, and
   * it is the throw that undoes it; the row use-case translates the original `code`.
   */
  async persist(recordId: string, pending: PendingRowLink[]): Promise<void> {
    for (const item of pending) {
      const relationshipId = item.field.relationship?.relationshipId
      if (!relationshipId) {
        logger.error(
          `[row-links] campo "${item.field.slug}" sem relationshipId no persist: vinculos ignorados; rode "sh scripts/migrate.sh"`,
        )
        continue
      }

      const definition =
        await this.sources.definitions.findActiveDocument(relationshipId)
      if (!definition) continue

      // REVERSE: editing the "1" side reassigns the children FK (steals/orphans)
      // in the owner collection, 1:N/1:1 semantics without a pivot.
      if (
        RelationshipStorage.roleOfField(item.field) ===
        RELATIONSHIP_STORAGE.REVERSE
      ) {
        await this.persistReverse(item.field, definition, recordId, item.ids)
        continue
      }

      // PIVOT (and legacy fallback): reconciles the links (validates cardinality).
      const side = this.sideOf(definition, item.field)
      const { source, target } = await this.endpointFields(
        definition,
        item.field,
        side,
      )

      const result = await this.sources.links.replaceLinks({
        relationshipId: definition._id,
        recordId,
        side,
        desiredIds: item.ids,
        source,
        target,
      })

      if (result.isLeft()) {
        throw new WriteRefusalError({
          kind: WRITE_REFUSAL.RELATIONSHIP_LINK,
          refusal: result.value,
        })
      }
    }
  }

  /**
   * REVERSE: the FK of the assigned children becomes `recordId`, and those that
   * pointed to it but left the set are orphaned (`null`).
   * Reassigning "steals" the child from the previous parent (single FK = 1 parent).
   */
  private async persistReverse(
    field: Field,
    definition: RelationshipDefinition,
    recordId: string,
    ids: string[],
  ): Promise<void> {
    const { sourceField, targetField } = this.endpointMultiples(field)
    const owner = RelationshipStorage.ownerOf(
      definition,
      sourceField,
      targetField,
    )
    if (!owner) return

    const collection = await this.ownerRows(owner.tableId)
    if (!collection) return

    if (ids.length > 0) {
      await collection.updateMany(
        { _id: { $in: ids } },
        { $set: { [owner.fieldSlug]: recordId } },
      )
    }

    await collection.updateMany(
      { [owner.fieldSlug]: recordId, _id: { $nin: ids } },
      { $set: { [owner.fieldSlug]: null } },
    )
  }

  /**
   * The collection of the FK owner table, by the table **id**. The name does not come
   * from the slug stored in the definition: it comes from the `Table` document, read under the current
   * plan — a table of another environment does not resolve.
   */
  private async ownerRows(
    tableId: string,
  ): Promise<Pick<RowCollection, 'find' | 'updateMany'> | null> {
    const table = await this.ownerTable(tableId)
    if (!table) return null
    return this.sources.rows(table)
  }

  private async ownerTable(tableId: string): Promise<Table | null> {
    return this.sources.tables.activeDetail(tableId)
  }

  // Every RELATIONSHIP field is managed by links; a field without definition is handled
  // (zeroed/logged) above, it never falls into an embedded read/write.
  private relationshipFields(fields: Field[]): Field[] {
    return fields.filter((field) => field.type === FIELD_TYPE.RELATIONSHIP)
  }

  private sideOf(
    definition: RelationshipDefinition,
    field: Pick<Field, '_id'>,
  ): RelationshipSide {
    if (definition.source.field._id === field._id)
      return RELATIONSHIP_SIDE.SOURCE
    return RELATIONSHIP_SIDE.TARGET
  }

  /**
   * Both endpoints (this field and the mirror), in source/target order, for
   * the link rules to read `multiple` and `max`.
   */
  private async endpointFields(
    definition: RelationshipDefinition,
    field: RelationshipLinkEnd,
    side: RelationshipSide,
  ): Promise<{ source: RelationshipLinkEnd; target: RelationshipLinkEnd }> {
    const mirror = await this.sources.fields.findActiveById(
      RelationshipStorage.endpointOf(
        definition,
        RelationshipStorage.opposite(side),
      ).field._id,
    )
    const mirrorEnd: RelationshipLinkEnd = {
      multiple: Boolean(mirror?.multiple),
      relationship: mirror?.relationship ?? null,
    }

    if (side === RELATIONSHIP_SIDE.SOURCE)
      return { source: field, target: mirrorEnd }
    return { source: mirrorEnd, target: field }
  }

  // Multiples of both endpoints in source/target order, derived from the
  // `field.relationship` itself (this.multiple + mirror.multiple), without a database round trip.
  private endpointMultiples(field: Field): EndpointMultiples {
    const config = field.relationship
    const thisField = { multiple: Boolean(field.multiple) }
    const otherField = { multiple: Boolean(config?.mirror?.multiple) }

    if (config?.side === RELATIONSHIP_SIDE.TARGET) {
      return { sourceField: otherField, targetField: thisField }
    }
    return { sourceField: thisField, targetField: otherField }
  }

  private toIds(value: RowWriteValue | RowFormattableValue): string[] {
    if (value === null || value === undefined) return []
    if (Array.isArray(value))
      return [...value].flatMap((item) => this.oneId(item))
    return this.oneId(value)
  }

  /** The id of an item: the raw string, or the `_id` of the already populated document. */
  private oneId(
    item:
      RowWriteValue | RowFormattableValue | RowFieldItem | RowFieldGroupItem,
  ): string[] {
    // Empty text is not an id: `ObjectIds.idOfOrNull` would return it as is.
    const id = ObjectIds.idOfOrNull(item)
    if (!id) return []
    return [id]
  }
}
