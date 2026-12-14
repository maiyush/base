/**
 * The pieces the relationship migrations share.
 *
 * 14, 15 and 23 deal with the same subject -- promoting a RELATIONSHIP field to
 * top-level, materializing definition/links and repairing what was left half done --
 * and so they repeated the same ~130 lines: the raw field doc, the id
 * reading, the `_schema` fragment, writing a path into the schema, resolving the
 * source's label field and building the mirror field.
 *
 * Same reason the `migration-runner` here was born: the skeleton was
 * identical in all of them, and keeping it in copies meant fixing a defect N
 * times. None of the three changes behavior because of this -- it is pure extraction.
 *
 * Runs as a standalone script, outside the kernel: the loose-function escape the
 * doc already documents for migrations and for `TaskLogger`.
 */

import {
  RELATIONSHIP_ON_DELETE,
  SCHEMA_TYPE,
  FieldPresets,
  TitleFields,
} from '@lowcodejs/shared'
import type { TableSchema, RowCollectionDocument } from '@lowcodejs/shared'
import type { Collection, Db } from 'mongodb'
import { ObjectId } from 'mongodb'

import { ObjectIds } from '#repositories/shared/object-id'

import { FieldOrder } from './_shared.field-order'

/** The table as the driver hands it to the migrations: raw ids, no populate. */
export type TableDoc = {
  _id: ObjectId
  name?: string
  slug: string
  rowSlugFieldId?: ObjectId | null
  // `title` holds the field **id**, as a String -- see `models/table.ts`.
  layoutFields?: { title?: string | null } | null
  fields?: ObjectId[]
  fieldOrderList?: ObjectId[]
  fieldOrderForm?: ObjectId[]
  fieldOrderFilter?: ObjectId[]
  fieldOrderDetail?: ObjectId[]
}

export type FieldDoc = {
  _id: ObjectId
  name?: string
  slug: string
  type?: string
  multiple?: boolean
  native?: boolean
  trashed?: boolean
  group?: { slug?: string } | null
  relationship?: {
    table?: { _id?: ObjectId | null; slug?: string }
    field?: { _id?: ObjectId | null; slug?: string }
    relationshipId?: ObjectId | null
  } | null
}

export class RelationshipMigration {
  static toIdArray(value: unknown): string[] {
    if (value === null || value === undefined) return []
    let items: unknown[] = [value]
    if (Array.isArray(value)) items = value
    const ids: string[] = []
    for (const item of items) {
      // Text, `ObjectId` (hex) or a document with `_id`; a number becomes its
      // text, like the `String()` from before.
      let str = ObjectIds.idOfOrNull(item) ?? ''
      if (typeof item === 'number') str = String(item)
      if (str.length > 0) ids.push(str)
    }
    return ids
  }

  static relationshipSchemaFragment(refTableId: ObjectId): TableSchema[string] {
    return [
      {
        type: SCHEMA_TYPE.OBJECT_ID,
        required: false,
        ref: refTableId.toString(),
      },
    ]
  }

  /**
   * `_schema` fragment of the OWNS_FK side (17): single ObjectId (not an array) with
   * a ref to the pointed table; mirrors the TableSchemaBuilder in the OWNS_FK role.
   */
  static ownerSchemaFragment(refTableId: ObjectId): TableSchema[string] {
    return {
      type: SCHEMA_TYPE.OBJECT_ID,
      required: false,
      ref: refTableId.toString(),
    }
  }

  static async setSchemaPath(
    systemDb: Db,
    tableId: ObjectId,
    fieldSlug: string,
    refTableId: ObjectId,
  ): Promise<void> {
    await systemDb.collection('tables').updateOne(
      { _id: tableId },
      {
        $set: {
          [`_schema.${fieldSlug}`]:
            RelationshipMigration.relationshipSchemaFragment(refTableId),
        },
      },
    )
  }

  /**
   * The field that labels the record of the source table.
   *
   * The whole choice lives in `TitleFields.pick` (`shared/src/records/table.ts`),
   * which absorbed this copy -- it was byte for byte the same as the services', but it runs
   * as a standalone script, over the driver's raw document and outside the DI
   * container, and that is why the resolver is a pure function and not a facade method.
   *
   * What is left here is only the edge: fetching the fields and converting `ObjectId` to
   * string on the way in and back. `layoutFields.title` is already a String in the schema
   * (`models/table.ts`), so only `rowSlugFieldId` needs conversion.
   */
  static async resolveSourceLabelField(
    systemDb: Db,
    sourceTable: TableDoc,
    fallback: { _id: ObjectId; slug: string },
  ): Promise<{ _id: ObjectId; slug: string }> {
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const ids = sourceTable.fields ?? []
    const candidates = await fieldsCol.find({ _id: { $in: ids } }).toArray()

    const byId = new Map(candidates.map((f) => [f._id.toString(), f]))

    const picked = TitleFields.pick({
      layoutFieldsTitle: sourceTable.layoutFields?.title ?? null,
      rowSlugFieldId: sourceTable.rowSlugFieldId?.toString() ?? null,
      fields: candidates.map((f) => ({
        _id: f._id.toString(),
        slug: f.slug,
        type: f.type,
        native: f.native,
        trashed: f.trashed,
      })),
    })

    if (!picked) return fallback

    const original = byId.get(picked._id)
    if (!original) return fallback

    return { _id: original._id, slug: original.slug }
  }

  /**
   * The raw doc of a RELATIONSHIP field with the defaults of a normally created
   * field (a raw insert does not apply schema defaults). `side`/`formMode` only
   * go in when passed: the FIELD_GROUP remodel writes without them.
   */
  static buildRelationshipFieldDoc(params: {
    _id: ObjectId
    name: string
    slug: string
    multiple: boolean
    visible: boolean
    allowCreateRelationshipRecords: boolean
    refTable: { _id: ObjectId; slug: string }
    refField: { _id: ObjectId; slug: string }
    relationshipId: ObjectId
    side?: RelationshipSide
    formMode?: string
    now: Date
  }): RowCollectionDocument {
    const relationship: RowCollectionDocument = {
      table: { _id: params.refTable._id, slug: params.refTable.slug },
      field: { _id: params.refField._id, slug: params.refField.slug },
      order: 'asc',
      customLabel: false,
      labelParts: [],
      labelSeparator: ' - ',
      visible: params.visible,
      relationshipId: params.relationshipId,
    }
    if (params.side !== undefined) relationship.side = params.side
    if (params.formMode !== undefined) relationship.formMode = params.formMode

    return {
      _id: params._id,
      name: params.name,
      slug: params.slug,
      type: 'RELATIONSHIP',
      required: false,
      multiple: params.multiple,
      format: null,
      showInFilter: false,
      permissions: FieldPresets.permissions(true, true, true),
      widthInForm: 50,
      widthInList: 10,
      widthInDetail: null,
      tip: null,
      defaultValue: null,
      locked: false,
      native: false,
      allowCustomDropdownOptions: false,
      allowCreateRelationshipRecords: params.allowCreateRelationshipRecords,
      relationship,
      dropdown: [],
      category: [],
      group: null,
      createdAt: params.now,
      updatedAt: params.now,
      trashed: false,
      trashedAt: null,
    }
  }

  /** The mirror field in the target: hidden, `target` side, without creating a record. */
  static buildMirrorFieldDoc(params: {
    _id: ObjectId
    name: string
    slug: string
    multiple: boolean
    sourceTable: TableDoc
    labelField: { _id: ObjectId; slug: string }
    relationshipId: ObjectId
    now: Date
  }): RowCollectionDocument {
    return RelationshipMigration.buildRelationshipFieldDoc({
      _id: params._id,
      name: params.name,
      slug: params.slug,
      multiple: params.multiple,
      visible: false,
      allowCreateRelationshipRecords: false,
      refTable: params.sourceTable,
      refField: params.labelField,
      relationshipId: params.relationshipId,
      side: 'target',
      formMode: 'select',
      now: params.now,
    })
  }

  /**
   * The FK owner side of a definition (17, 27): the non-multiple one (1:N); source
   * by convention in 1:1. `manyToMany` (both multiple) stays in the pivot and the
   * caller decides what to do before using the owner.
   */
  static async resolveOwnerSide(
    systemDb: Db,
    def: DefinitionDoc,
  ): Promise<{
    sourceMultiple: boolean
    targetMultiple: boolean
    manyToMany: boolean
    ownerSide: RelationshipSide
    ownerEndpoint: Endpoint
    otherEndpoint: Endpoint
  }> {
    const fieldsCol = systemDb.collection<{
      _id: ObjectId
      multiple?: boolean
    }>('fields')
    const sourceField = await fieldsCol.findOne({ _id: def.source.field._id })
    const targetField = await fieldsCol.findOne({ _id: def.target.field._id })
    const sourceMultiple = Boolean(sourceField?.multiple)
    const targetMultiple = Boolean(targetField?.multiple)

    let ownerSide: RelationshipSide = 'source'
    if (sourceMultiple && !targetMultiple) ownerSide = 'target'

    let ownerEndpoint = def.source
    let otherEndpoint = def.target
    if (ownerSide === 'target') {
      ownerEndpoint = def.target
      otherEndpoint = def.source
    }

    return {
      sourceMultiple,
      targetMultiple,
      manyToMany: sourceMultiple && targetMultiple,
      ownerSide,
      ownerEndpoint,
      otherEndpoint,
    }
  }

  /** The ends of a link seen from the FK owner: the owner row and the pointed id. */
  static linkEndsFor(
    link: LinkDoc,
    ownerSide: RelationshipSide,
  ): { ownerRowId: ObjectId; otherId: ObjectId } {
    if (ownerSide === 'target') {
      return { ownerRowId: link.targetId, otherId: link.sourceId }
    }
    return { ownerRowId: link.sourceId, otherId: link.targetId }
  }

  /**
   * Creates one link per embedded id in `row[fieldSlug]` (idempotent through the upsert) and
   * `$unset`s the array when every link of the row exists. With
   * `dropInvalidIds` (23), an id that is not an ObjectId (loose text from an old import)
   * is dropped first: counted as a failure it held the row with the embedded array
   * forever. Without it (15), it becomes a row failure and the embedded array stays.
   */
  static async backfillLinksFromEmbedded(
    dataDb: Db,
    linksCol: Collection,
    params: {
      sourceSlug: string
      fieldSlug: string
      definitionId: ObjectId
      now: Date
      dropInvalidIds: boolean
    },
  ): Promise<{ linksEnsured: number; failedRows: number }> {
    const { sourceSlug, fieldSlug, definitionId, now } = params
    const sourceCol = dataDb.collection(sourceSlug)
    const rows = await sourceCol
      .find({ [fieldSlug]: { $exists: true, $nin: [null, []] } })
      .toArray()

    let linksEnsured = 0
    let failedRows = 0
    for (const row of rows) {
      let ids = RelationshipMigration.toIdArray(row[fieldSlug])
      if (params.dropInvalidIds) ids = ids.filter((id) => ObjectId.isValid(id))
      let order = 0
      let okForRow = true
      for (const targetId of ids) {
        try {
          const targetObjectId = new ObjectId(targetId)
          await linksCol.updateOne(
            {
              relationshipId: definitionId,
              sourceId: row._id,
              targetId: targetObjectId,
            },
            {
              $setOnInsert: {
                relationshipId: definitionId,
                sourceId: row._id,
                targetId: targetObjectId,
                order,
                metadata: null,
                createdAt: now,
                updatedAt: now,
              },
            },
            { upsert: true },
          )
          linksEnsured++
          order++
        } catch {
          okForRow = false
        }
      }

      // $unset only when every link of the row exists (no data loss).
      const linkCount = await linksCol.countDocuments({
        relationshipId: definitionId,
        sourceId: row._id,
      })
      if (okForRow && linkCount >= ids.length) {
        await sourceCol.updateOne(
          { _id: row._id },
          { $unset: { [fieldSlug]: '' } },
        )
      } else {
        failedRows++
      }
    }

    return { linksEnsured, failedRows }
  }

  /**
   * Materializes an embedded RELATIONSHIP field (15, 23): detects N:N by the
   * ref count, creates mirror + definition, the links, links the source field
   * and injects the mirror into the target, with the `_schema` of both tables. Source and
   * target already resolved by the caller (each migration finds and logs its own
   * way). If a live definition already exists for the field, it only relinks
   * (`existing: true`) -- never duplicates def/mirror; migration 28's partial UNIQUE
   * index would also prevent the insert.
   */
  static async materializeRelationshipField(params: {
    systemDb: Db
    dataDb: Db
    field: FieldDoc
    sourceTable: TableDoc
    targetTable: TableDoc
    now: Date
    dropInvalidIds: boolean
  }): Promise<
    | { existing: true }
    | {
        existing: false
        linksEnsured: number
        failedRows: number
        targetMultiple: boolean
      }
  > {
    const { systemDb, dataDb, field, sourceTable, targetTable, now } = params
    const tablesCol = systemDb.collection<TableDoc>('tables')
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const defsCol = systemDb.collection('relationship-definitions')
    const linksCol = systemDb.collection('relationship-links')

    // Detects N:N: a target referenced by >1 source becomes multiple.
    const rows = await dataDb
      .collection(sourceTable.slug)
      .find({ [field.slug]: { $exists: true, $nin: [null, []] } })
      .toArray()
    const targetRefCount = new Map<string, number>()
    for (const row of rows) {
      for (const id of RelationshipMigration.toIdArray(row[field.slug])) {
        targetRefCount.set(id, (targetRefCount.get(id) ?? 0) + 1)
      }
    }
    let targetMultiple = false
    for (const count of targetRefCount.values()) {
      if (count > 1) {
        targetMultiple = true
        break
      }
    }

    const existingDef = await defsCol.findOne({
      trashed: { $ne: true },
      'source.field._id': field._id,
    })
    if (existingDef) {
      await fieldsCol.updateOne(
        { _id: field._id },
        { $set: { 'relationship.relationshipId': existingDef._id } },
      )
      return { existing: true }
    }

    const definitionId = new ObjectId()
    const mirrorFieldId = new ObjectId()
    const mirrorSlug = `${sourceTable.slug}__rel_${field.slug}`

    // 1. Mirror field in the target.
    const mirrorLabelField =
      await RelationshipMigration.resolveSourceLabelField(
        systemDb,
        sourceTable,
        { _id: field._id, slug: field.slug },
      )
    const mirrorDoc = RelationshipMigration.buildMirrorFieldDoc({
      _id: mirrorFieldId,
      name: sourceTable.name ?? sourceTable.slug,
      slug: mirrorSlug,
      multiple: targetMultiple,
      sourceTable,
      labelField: mirrorLabelField,
      relationshipId: definitionId,
      now,
    })
    // Collection without a generic type: the mirror doc is a full Record.
    await systemDb.collection('fields').insertOne(mirrorDoc)

    // 2. RelationshipDefinition.
    await defsCol.insertOne({
      _id: definitionId,
      name: `${sourceTable.name ?? sourceTable.slug} ↔ ${targetTable.name ?? targetTable.slug}`,
      source: {
        table: { _id: sourceTable._id, slug: sourceTable.slug },
        field: { _id: field._id, slug: field.slug },
        visible: true,
        label: field.name ?? field.slug,
      },
      target: {
        table: { _id: targetTable._id, slug: targetTable.slug },
        field: { _id: mirrorFieldId, slug: mirrorSlug },
        visible: false,
        label: sourceTable.name ?? sourceTable.slug,
      },
      onDelete: RELATIONSHIP_ON_DELETE.CASCADE,
      trashed: false,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    })

    // 3. Links + per-row validation before the $unset.
    const { linksEnsured, failedRows } =
      await RelationshipMigration.backfillLinksFromEmbedded(dataDb, linksCol, {
        sourceSlug: sourceTable.slug,
        fieldSlug: field.slug,
        definitionId,
        now,
        dropInvalidIds: params.dropInvalidIds,
      })

    // 4. Sets relationshipId/visible on the source field.
    await fieldsCol.updateOne(
      { _id: field._id },
      {
        $set: {
          'relationship.relationshipId': definitionId,
          'relationship.visible': true,
          'relationship.side': 'source',
          'relationship.formMode': 'select',
        },
      },
    )

    // 5. Injects the mirror into target.fields + fieldOrder*.
    await tablesCol.updateOne(
      { _id: targetTable._id },
      { $addToSet: FieldOrder.fieldRefs(mirrorFieldId) },
    )

    // 6. `_schema` of both tables (source: required:false, the values live
    // in the links; target: the mirror path with a ref to the source table).
    await RelationshipMigration.setSchemaPath(
      systemDb,
      sourceTable._id,
      field.slug,
      targetTable._id,
    )
    await RelationshipMigration.setSchemaPath(
      systemDb,
      targetTable._id,
      mirrorSlug,
      sourceTable._id,
    )

    return { existing: false, linksEnsured, failedRows, targetMultiple }
  }
}

/** One side of a RelationshipDefinition, as migrations 18 and 28 read it. */
export type Endpoint = {
  table: { _id: ObjectId; slug: string }
  field: { _id: ObjectId; slug: string }
  visible?: boolean
  label?: string
}

/** The raw RelationshipDefinition, as migrations 17, 18, 27 and 28 read it. */
export type DefinitionDoc = {
  _id: ObjectId
  name?: string
  source: Endpoint
  target: Endpoint
}

/** A link of the `relationship-links` pivot. */
export type LinkDoc = {
  _id: ObjectId
  relationshipId: ObjectId
  sourceId: ObjectId
  targetId: ObjectId
}

export type RelationshipSide = 'source' | 'target'
