import type { Dropdown, Field as FieldRecord } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Document } from 'mongodb'

import type { FieldGroupRef } from '#domain/field/field.entity'
import { Field } from '#domain/field/field.entity'
import { FIELD_MODEL } from '#models/field'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { Found } from '#repositories/shared/or-fail'
import type { ScopedCollection } from '#repositories/shared/scoped-collection'

import type {
  FieldOpening,
  FieldRelationshipTarget,
  FieldScope,
} from './field.repository'
import { FieldRepository } from './field.repository'

/**
 * The `fields` collection of the current workspace. A field has no reference
 * to load: the read is the stored configuration with the defaults. Private to
 * the repository: nothing outside sees the collection (`backend-fastify.md`
 * §4).
 */
class FieldDocuments extends MongoDocuments<FieldRecord> {
  constructor() {
    super(Database.systemDb, FIELD_MODEL)
  }
}

@Service()
export default class FieldMongoRepository extends FieldRepository {
  private readonly documents = new FieldDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  // ── Route (entity) ────────────────────────────────────────

  async findInScope(
    scope: FieldScope,
    id: string,
    options: { readonly includeTrashed?: boolean } = {},
  ): Promise<Field | null> {
    const found = await this.detailInScope(scope, id, options)
    if (!found) return null
    return Field.restore(found)
  }

  async detailInScope(
    scope: FieldScope,
    id: string,
    options: { readonly includeTrashed?: boolean } = {},
  ): Promise<FieldRecord | null> {
    const filter: Document = { _id: id }
    if (!options.includeTrashed) filter.trashed = false

    const found = this.documents.entityOrNull(
      await this.collection().findOne(filter),
    )
    if (!found) return null
    if (!scope.fields.some((item) => item._id === found._id)) return null
    return found
  }

  async save(field: Field): Promise<FieldRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: field.id },
      { $set: field.changes() },
    )
    return this.documents.entityOrNull(doc)
  }

  // ── Writes by intention ───────────────────────────────────

  async open(opening: FieldOpening): Promise<FieldRecord> {
    return this.documents.create(opening)
  }

  async openMany(
    openings: ReadonlyArray<FieldOpening>,
  ): Promise<FieldRecord[]> {
    return this.documents.createMany([...openings])
  }

  async assignGroup(
    id: string,
    group: FieldGroupRef,
  ): Promise<FieldRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: id },
      { $set: { group } },
    )
    return this.documents.entityOrNull(doc)
  }

  async setRelationship(
    id: string,
    relationship: FieldRecord['relationship'],
    options: { readonly multiple?: boolean } = {},
  ): Promise<void> {
    const patch: {
      relationship: FieldRecord['relationship']
      multiple?: boolean
    } = { relationship }
    if (options.multiple !== undefined) patch.multiple = options.multiple

    await Found.orFail(
      this.collection().findOneAndUpdate({ _id: id }, { $set: patch }),
    )
  }

  async retargetRelationship(
    id: string,
    target: FieldRelationshipTarget,
    whole: boolean,
  ): Promise<FieldRecord | null> {
    let patch: Document = {
      'relationship.table': target.table,
      'relationship.field': target.field,
      'relationship.order': target.order,
    }
    if (whole) patch = { relationship: target }

    const doc = await this.collection().findOneAndUpdate(
      { _id: id },
      { $set: patch },
    )
    return this.documents.entityOrNull(doc)
  }

  async followTableSlug(tableId: string, slug: string): Promise<void> {
    await this.collection().updateMany(
      { 'relationship.table._id': tableId },
      { $set: { 'relationship.table.slug': slug } },
    )
  }

  async writeDropdown(
    id: string,
    dropdown: ReadonlyArray<Dropdown>,
  ): Promise<FieldRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: id },
      { $set: { dropdown: [...dropdown] } },
    )
    return this.documents.entityOrNull(doc)
  }

  async addDropdownOption(
    id: string,
    option: Dropdown,
  ): Promise<FieldRecord | null> {
    const doc = await this.collection().findOneAndUpdate(
      { _id: id, 'dropdown.label': { $ne: option.label } },
      { $push: { dropdown: option } },
      { returnDocument: 'after' },
    )
    return this.documents.entityOrNull(doc)
  }

  async markTrashed(id: string, at: Date): Promise<void> {
    await Found.orFail(
      this.collection().findOneAndUpdate(
        { _id: id },
        { $set: { trashed: true, trashedAt: at } },
      ),
    )
  }

  async delete(id: string): Promise<void> {
    await this.collection().deleteOne({ _id: id })
  }

  async deleteMany(ids: ReadonlyArray<string>): Promise<void> {
    await this.collection().deleteMany({ _id: { $in: [...ids] } })
  }

  // ── Reads (response shape) ────────────────────────────────

  async findActiveById(id: string): Promise<FieldRecord | null> {
    const doc = await this.collection().findOne({ _id: id, trashed: false })
    return this.documents.entityOrNull(doc)
  }

  async isMultiple(id: string): Promise<boolean> {
    const doc = await this.collection().findOne(
      { _id: id },
      { projection: { multiple: 1 } },
    )
    return Boolean(doc?.multiple)
  }

  async hasRelationship(id: string): Promise<boolean> {
    const doc = await this.collection().findOne(
      { _id: id },
      { projection: { relationship: 1 } },
    )
    return Boolean(doc?.relationship)
  }

  async activeIdsPointingTo(tableId: string): Promise<string[]> {
    const docs = await this.collection()
      .find({ 'relationship.table._id': tableId, trashed: { $ne: true } })
      .toArray()
    return docs.map((doc) => doc._id.toString())
  }
}
