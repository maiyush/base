import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import type { Db, Document, FindOptions, WithId } from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import type { FieldSpec, ModelDefinition } from '#core/define-model'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'
import { OwnerOrder } from '#repositories/shared/owner-order'
import { ScopedCollection } from '#repositories/shared/scoped-collection'

/**
 * The documents of one model, as a Mongo repository reads and writes them
 * (`backend-fastify.md` §4): the scoped collection (`collection()`), the
 * mapping to the read shape (`entity()`) and the refs every read of the model
 * loads (`hydrate()`, overridden per repository).
 *
 * Private to the implementations: each `<e>.mongo.repository.ts` keeps its own
 * subclass, and nothing outside `repositories/` (and the spec fixtures) sees
 * the collection. It used to be the `ModelStore` the use-cases queried, kept
 * in a module-level `STORES` map; both went with the repositories
 * (`domain.md` §11.2).
 */
export abstract class MongoDocuments<
  T extends object,
  TDoc extends Document = Document,
> {
  // In the body, and not as a field initializer: the production build's esbuild
  // evaluates the initializer before storing the parameter
  // property, and `this.definition` arrived `undefined` there (the dev swc did not).
  readonly fields: Record<string, FieldSpec>

  protected constructor(
    private readonly db: () => Db,
    readonly definition: ModelDefinition<T>,
  ) {
    this.fields = ModelRegistry.storedFields(definition)
  }

  collection(): ScopedCollection<TDoc> {
    return new ScopedCollection<TDoc>(this.db, this.definition)
  }

  /**
   * The definition defaults on what the read document does not have — Mongoose
   * applied them when hydrating: an old document without `groups` arrived with `[]`, and the
   * use-case counts on that.
   */
  private withDefaults(doc: Document): Document {
    return ModelCast.applyDefaults(this.fields, doc)
  }

  entity(doc: Document): T {
    return ModelEntity.toEntity<T>(this.fields, this.withDefaults(doc), {
      derive: this.definition.derive,
    })
  }

  entities(docs: Document[]): T[] {
    return docs.map((doc) => this.entity(doc))
  }

  /** `hydrate` + `entity`: the read as the response brings it. */
  async toEntity(doc: WithId<TDoc>): Promise<T> {
    await this.hydrate([doc])
    return this.entity(doc)
  }

  /** `hydrate` + `entities`. */
  async toEntities(docs: WithId<TDoc>[]): Promise<T[]> {
    await this.hydrate(docs)
    return this.entities(docs)
  }

  /** `entity()` that accepts the `null` of `findOne`: the `doc?.toJSON() ?? null` from before. */
  entityOrNull(doc: Document | null): T | null {
    if (!doc) return null
    return this.entity(doc)
  }

  /** `ModelEntity.toEntity()` that accepts the `null` of `findOne`. */
  async toEntityOrNull(doc: WithId<TDoc> | null): Promise<T | null> {
    if (!doc) return null
    return this.toEntity(doc)
  }

  /**
   * The entity **with** the `hidden` fields — for whoever read with
   * `includeHidden` and needs the secret (the Setting reads the API key to
   * use it, not to return it). It never goes to a response.
   */
  entityWithHidden(doc: Document): T {
    return ModelEntity.toEntity<T>(this.fields, this.withDefaults(doc), {
      keepHidden: true,
      derive: this.definition.derive,
    })
  }

  /**
   * Loads, on the read documents, the refs the response brings populated.
   * The base loads nothing; each model's store overrides it with the
   * `loadRefs` the schema did in `pre(/^find/)`.
   */
  hydrate(docs: WithId<TDoc>[]): Promise<void> {
    void docs
    return Promise.resolve()
  }

  /**
   * The old `Model.create(...)`: inserts and returns the entity, with the
   * defaults, the environment stamp and the refs every read brings. Whoever only
   * needs the id uses `collection().insertOne()`.
   */
  async create(doc: Document): Promise<T> {
    const { insertedId } = await this.collection().insertOne(doc)
    // Re-read by `_id`, without the plane filter: the document has just been
    // stored with the `workspace` the caller asked for (or the stamp), and
    // Mongoose's `Model.create` returned the doc without re-reading — a `create` with the
    // environment of another plane threw "insert sem leitura" here.
    const created = await this.collection()
      .unscoped()
      .findOne({ _id: insertedId })
    if (!created) throw new Error(`${this.definition.name}: insert sem leitura`)
    return this.toEntity(created)
  }

  /**
   * The old `Model.insertMany(...)`: inserts and returns the entities, in input
   * order. An empty list does not touch the database (`insertMany([])` throws).
   */
  async createMany(docs: Document[]): Promise<T[]> {
    if (docs.length === 0) return []
    const { insertedIds } = await this.collection().insertMany(docs)
    const ids = Object.values(insertedIds)
    const created = await this.collection()
      .unscoped()
      .find({ _id: { $in: ids } })
      .toArray()
    // `OwnerOrder.inOrder` silently discards an id without a document; here a missing one is an error.
    const ordered = OwnerOrder.inOrder(ids, created)
    if (ordered.length !== ids.length)
      throw new Error(`${this.definition.name}: insertMany sem leitura`)
    return this.toEntities(ordered)
  }

  /** `find` + `hydrate` + `entities`. */
  async list(filter: Document = {}, options?: FindOptions): Promise<T[]> {
    const docs = await this.collection().find(filter, options).toArray()
    return this.toEntities(docs)
  }

  /** `findOne` + `hydrate` + `entity`, or `null`. */
  async read(filter: Document, options?: FindOptions): Promise<T | null> {
    const doc = await this.collection().findOne(filter, options)
    return this.toEntityOrNull(doc)
  }

  /**
   * The documents of the ids, **including those in the trash**: repeated ids count
   * once and what is not an ObjectId stays out (it would match nothing).
   */
  async findManyByIds(ids: string[]): Promise<T[]> {
    const valid = [...new Set(ids)].filter((id) => OBJECT_ID_REGEX.test(id))
    if (valid.length === 0) return []
    const docs = await this.collection()
      .find({ _id: { $in: valid } })
      .toArray()
    return await this.toEntities(docs)
  }

  /**
   * `$set` with `upsert`: the document that matches the filter, created if missing, as an
   * entity (without `hydrate`). The per-plugin and per-field config is like that.
   */
  async upsert(filter: Document, set: Document): Promise<T> {
    const doc = await this.collection().findOneAndUpdate(
      filter,
      { $set: set },
      { upsert: true },
    )
    if (!doc) throw new Error(`${this.definition.name}: upsert sem leitura`)
    return this.entity(doc)
  }
}
