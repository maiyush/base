import type { Merge } from '@lowcodejs/shared'
import type {
  AggregateOptions,
  AggregationCursor,
  AnyBulkWriteOperation,
  BulkWriteOptions,
  BulkWriteResult,
  Collection,
  CountDocumentsOptions,
  Db,
  DeleteOptions,
  DeleteResult,
  Document,
  Filter,
  FindCursor,
  FindOneAndDeleteOptions,
  FindOneAndUpdateOptions,
  FindOptions,
  InsertManyResult,
  InsertOneResult,
  ObjectId,
  OptionalId,
  OptionalUnlessRequiredId,
  ReplaceOptions,
  UpdateFilter,
  UpdateManyModel,
  UpdateOneModel,
  UpdateOptions,
  UpdateResult,
  WithId,
  WithoutId,
} from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import type { AnyModelDefinition, FieldSpec } from '#core/define-model'
import { TenantScope } from '#core/tenant-scope'
import { ModelCast, WRITE } from '#repositories/shared/model-cast'
import { ModelUpdate } from '#repositories/shared/model-update'
import { ModelValidation } from '#repositories/shared/model-validation'
import { ObjectIds } from '#repositories/shared/object-id'

/** The driver casts and the aggregation stages the scoped collection writes the workspace filter with. */
class ScopeStages {
  /**
   * The driver generics (`Filter<TDoc>`, `UpdateFilter<TDoc>`) are
   * too structural to accept the object built here, which is the same
   * document with the ids converted and the environment added. The conversions
   * stay in these helpers, and nowhere else in the file.
   */
  static readonly asFilter = <TDoc extends Document>(
    doc: Document,
  ): Filter<TDoc> => {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: the driver generic does not accept the Document built here
    return doc as Filter<TDoc>
  }

  static readonly asUpdate = <TDoc extends Document>(
    doc: Document,
  ): UpdateFilter<TDoc> => {
    return doc
  }

  static readonly asInsert = <TDoc extends Document>(
    doc: Document,
  ): OptionalUnlessRequiredId<TDoc> => {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: the driver generic does not accept the Document built here
    return doc as OptionalUnlessRequiredId<TDoc>
  }

  static readonly asBulkInsert = <TDoc extends Document>(
    doc: Document,
  ): OptionalId<TDoc> => {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: the driver generic does not accept the Document built here
    return doc as OptionalId<TDoc>
  }

  private static readonly asReplacement = <TDoc extends Document>(
    doc: Document,
  ): WithoutId<TDoc> => {
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- `mongodb` package boundary: the driver generic does not accept the Document built here
    return doc as WithoutId<TDoc>
  }

  /** The already prepared replacement, with `updatedAt` as in every update. */
  static readonly touchedReplacement = <TDoc extends Document>(
    prepared: Document,
  ): WithoutId<TDoc> => {
    return ScopeStages.asReplacement<TDoc>({
      ...prepared,
      updatedAt: new Date(),
    })
  }

  /**
   * The stage with the environment `$match` inside what it reads from another
   * collection. Recursive: `$lookup` and `$unionWith` carry their own pipeline, and
   * `$facet` carries one per branch — a `$lookup` hidden inside any of them
   * would join without a filter all the same.
   */
  static readonly scopeStage = (
    stage: Document,
    scoped: ReadonlySet<string>,
    match: Document,
  ): Document => {
    if ('$lookup' in stage)
      return ScopeStages.scopeJoin(stage, '$lookup', 'from', scoped, match)

    if ('$unionWith' in stage) {
      // Short form (`$unionWith: 'colecao'`): there is no pipeline to put the
      // filter in, so it becomes the long form, which is the same union with a pipeline.
      if (typeof stage.$unionWith === 'string') {
        if (!scoped.has(stage.$unionWith)) return stage
        return ScopeStages.scopeJoin(
          { $unionWith: { coll: stage.$unionWith } },
          '$unionWith',
          'coll',
          scoped,
          match,
        )
      }
      return ScopeStages.scopeJoin(stage, '$unionWith', 'coll', scoped, match)
    }

    if ('$graphLookup' in stage)
      return ScopeStages.scopeGraph(stage, scoped, match)

    if ('$facet' in stage) {
      const facet: Document = {}
      for (const [branch, inner] of Object.entries<unknown>(
        ModelCast.documentOf(stage.$facet),
      )) {
        facet[branch] = ScopeStages.scopePipeline(inner, scoped, match)
      }
      return { ...stage, $facet: facet }
    }

    return stage
  }

  /**
   * `$lookup` and `$unionWith`: the environment filter in front of the join
   * pipeline when the read collection (`from` in one, `coll` in the other) is scoped, and the
   * inner pipeline scoped too.
   */
  private static readonly scopeJoin = (
    stage: Document,
    key: '$lookup' | '$unionWith',
    collField: 'from' | 'coll',
    scoped: ReadonlySet<string>,
    match: Document,
  ): Document => {
    const join: Document = { ...ModelCast.documentOf(stage[key]) }
    const inner = ScopeStages.scopePipeline(join.pipeline, scoped, match)
    if (scoped.has(String(join[collField]))) inner.unshift({ $match: match })
    if (inner.length === 0) return stage
    join.pipeline = inner
    return { ...stage, [key]: join }
  }

  /**
   * `$graphLookup` has no `pipeline`: the recursive search only accepts a condition through
   * `restrictSearchWithMatch`, in query filter syntax
   * (https://www.mongodb.com/docs/manual/reference/operator/aggregation/graphlookup/).
   * The environment filter goes there, joined by `$and` with the caller's.
   */
  private static readonly scopeGraph = (
    stage: Document,
    scoped: ReadonlySet<string>,
    match: Document,
  ): Document => {
    const graph: Document = { ...ModelCast.documentOf(stage.$graphLookup) }
    if (!scoped.has(String(graph.from))) return stage

    const own: unknown = graph.restrictSearchWithMatch
    graph.restrictSearchWithMatch = match
    if (own) graph.restrictSearchWithMatch = { $and: [own, match] }

    return { ...stage, $graphLookup: graph }
  }

  private static readonly scopePipeline = (
    pipeline: unknown,
    scoped: ReadonlySet<string>,
    match: Document,
  ): Document[] => {
    if (!Array.isArray(pipeline)) return []
    return pipeline.map((stage: unknown) =>
      ScopeStages.scopeStage(ModelCast.documentOf(stage), scoped, match),
    )
  }
}

/** The aggregation stages that read **another** collection. */
const JOIN_STAGES = ['$lookup', '$unionWith', '$facet', '$graphLookup'] as const

/** `FindOptions` plus the explicit request for the `hidden` fields. */
export type ReadOptions = Merge<FindOptions, { includeHidden?: boolean }>

/**
 * The collection of a model, with what Mongoose did through plugins and
 * schemas and the driver does not: the environment filter on every read, write and
 * aggregation; the environment stamp on the new document; the id, date and
 * number cast by the declared shape; the defaults; and the projection that hides the
 * `hidden` fields.
 *
 * **Fail-closed.** A scoped model outside a scope throws (`scopeFilter()`
 * requires the `AsyncLocalStorage` store), and the only **read** shortcut is
 * `unscoped()`, explicit at the call site — it is the former `skipWorkspaceScope`,
 * which only a cross-plane populate legitimately used.
 *
 * On **write** there is no per-line shortcut: the environment is imposed by the execution
 * plan and the incoming document has no say (`enforceWorkspace`). Whoever
 * needs to write to another plan — migration, seeder, loader, provisioning —
 * opens `runUnfilteredAcrossWorkspaces()`, and only there the document decides.
 *
 * It is not a repository layer: it is the driver collection, with the same
 * vocabulary (`find`, `updateOne`, `aggregate`), and the use-case still
 * writes the query.
 */
export class ScopedCollection<TDoc extends Document = Document> {
  // In the body, not as a field initializer — see `MongoDocuments` (`repositories/shared/mongo-documents.ts`).
  private readonly fields: Record<string, FieldSpec>

  constructor(
    private readonly db: () => Db,
    readonly definition: AnyModelDefinition,
    private readonly bypass = false,
  ) {
    this.fields = ModelRegistry.storedFields(definition)
  }

  /** The same collection without the environment filter. A visible choice, per line. */
  unscoped(): ScopedCollection<TDoc> {
    return new ScopedCollection<TDoc>(this.db, this.definition, true)
  }

  /** The raw driver collection. Only for indexes and maintenance. */
  raw(): Collection<TDoc> {
    return this.db().collection<TDoc>(this.definition.collection)
  }

  private scope(): Filter<TDoc> | null {
    if (!this.definition.scoped || this.bypass) return null
    const filter = TenantScope.scopeFilter()
    if (!filter) return null
    return ScopeStages.asFilter<TDoc>({
      workspace: ObjectIds.toObjectIdOrNull(filter.workspace),
    })
  }

  /**
   * The caller filter, converted and wrapped by the environment one. It comes in as
   * `Document`, not `Filter<TDoc>`: the use-case writes `{ _id: '...' }` with the
   * id as text, as it always did, and it is this cast that makes it an `ObjectId`.
   */
  where(filter: Document): Filter<TDoc> {
    const cast = ModelCast.castFilter(this.fields, filter)
    const scope = this.scope()
    if (!scope) return ScopeStages.asFilter<TDoc>(cast)
    if (Object.keys(cast).length === 0) return scope
    return ScopeStages.asFilter<TDoc>({ $and: [scope, cast] })
  }

  /** The document as `insertOne` would store it — for whoever needs to see it first. */
  prepare(doc: Document): Document {
    return this.stamp(doc)
  }

  /** The document as `replaceOne` would store it: `strict`, cast, validation and scope. */
  prepareReplacement(doc: Document): Document {
    const out = ModelCast.castDocument(this.fields, this.strict(doc), WRITE)
    ModelValidation.validateDocument(this.fields, out)
    // `replaceOne` swaps the whole document: without the scope here, a replacement
    // without `workspace` erased the document environment (it fell into the installation)
    // and a replacement **with** `workspace` sent it to another
    // customer's plan. The filter only guarantees the source document is from this plan.
    this.enforceWorkspace(out)
    return out
  }

  /** The definition `strict` — on unless it turns it off. */
  private strict(doc: Document): Document {
    if (this.definition.strict === false) return doc
    return ModelCast.strictDocument(this.fields, doc)
  }

  private stamp(doc: Document): OptionalUnlessRequiredId<TDoc> {
    const now = new Date()
    let out: Document = ModelCast.castDocument(
      this.fields,
      ModelCast.applyDefaults(this.fields, this.strict(doc)),
      WRITE,
    )
    // After the defaults and the cast, as the Mongoose `save()` validated.
    ModelValidation.validateDocument(this.fields, out)
    out = { createdAt: now, updatedAt: now, ...out }
    this.enforceWorkspace(out)
    return ScopeStages.asInsert<TDoc>(out)
  }

  /**
   * The document environment, **imposed** by the execution plan.
   *
   * Before, the stamp was conditional on the document not bringing `workspace`
   * (`if (scoped && !doc.workspace)`), and `workspace` is a declared field of every
   * scoped model — `strict` lets it through. Whoever controlled the payload
   * chose the target environment and wrote into another customer's plan:
   * the read filter does not help, because the document is already born on the other side.
   *
   * The legitimate door to write to another plan remains open and remains
   * a single one — `runUnfilteredAcrossWorkspaces()`, maintenance (migration,
   * seeder, loader, provisioning), where there is no current plan to
   * impose. There, and only there, the document decides.
   */
  private enforceWorkspace(out: Document): void {
    const enforced = this.enforcedWorkspace()
    if (!enforced) return
    out.workspace = enforced.value
  }

  /**
   * The environment this execution imposes, or `null` when the choice belongs to the
   * writer — an unscoped model, or maintenance. Wrapped in an object because
   * `null` is a legitimate environment (the installation) and cannot mean
   * "no imposition".
   */
  private enforcedWorkspace(): { value: ObjectId | null } | null {
    if (!this.definition.scoped) return null
    const stamp = TenantScope.workspaceStampForWrite()
    if (!stamp.enforced) return null
    return { value: ObjectIds.toObjectIdOrNull(stamp.workspaceId) }
  }

  /**
   * Without a caller projection, the `hidden` fields stay out of the read.
   * `includeHidden` is the former `.select('+campo')`: whoever needs the hash or
   * the secret asks in writing, and reads the raw document — `entity()` still
   * deletes them; `entityWithHidden()` does not.
   */
  private withHidden(options?: ReadOptions): FindOptions | undefined {
    if (!options) return this.hiddenOrNothing(undefined)
    const { includeHidden, ...rest } = options
    if (includeHidden) return rest
    if (!rest.projection) return this.hiddenOrNothing(rest)

    // Caller projection: an inclusion does not bring `hidden` unless it asks for it
    // by name (and then it is `includeHidden`, not projection); an exclusion gets the
    // `hidden` on top — the Mongoose `select('-x')` also kept them out.
    const hidden = ModelCast.hiddenProjection(this.fields)
    if (Object.keys(hidden).length === 0) return rest
    const projection: Document = { ...rest.projection }
    const inclusive = Object.entries(projection).some(
      ([key, value]) => key !== '_id' && value !== 0 && value !== false,
    )
    for (const key of Object.keys(hidden)) {
      if (inclusive) delete projection[key]
      else projection[key] = 0
    }
    // An inclusion that only asked for `hidden` (`{ password: 1 }`) ended up empty, and an
    // empty projection is "everything" for the driver — the hash came out whole. What remains
    // is `_id`: the caller asked by name for what only `includeHidden` delivers.
    if (inclusive && !Object.keys(projection).some((key) => key !== '_id'))
      projection._id = 1
    return { ...rest, projection }
  }

  private hiddenOrNothing(options?: FindOptions): FindOptions | undefined {
    const projection = ModelCast.hiddenProjection(this.fields)
    if (Object.keys(projection).length === 0) return options
    return { ...options, projection }
  }

  /**
   * The caller update, converted and with `updatedAt`. With `upsert`, the
   * document being born gets what Mongoose gave through
   * `setDefaultsOnInsert`: the definition defaults, `createdAt` and the
   * environment stamp, in `$setOnInsert` — minus what another operator already writes,
   * because the driver refuses the same key in two operators.
   */
  private touch(update: Document, upsert = false): UpdateFilter<TDoc> {
    const cast = ModelUpdate.normalizeUpdate(this.fields, update, {
      strict: this.definition.strict !== false,
      touchSubdocuments: this.definition.touchSubdocuments !== false,
    })
    if (Array.isArray(cast)) return cast

    const now = new Date()
    const next: Document = {
      ...cast,
      $set: { ...ModelCast.documentOf(cast.$set), updatedAt: now },
    }
    // The environment comes from the plan, never from the update. `$set: { workspace }` on a
    // scoped model moved the document to another customer's plan — the
    // filter only guarantees it **left** this one — and `$setOnInsert:
    // { workspace }` did the same with the document the upsert creates, over
    // the stamp. Applies to every operator, `$unset` included: erasing the field
    // would leave the document in the installation.
    const enforced = this.enforcedWorkspace()
    if (enforced) {
      for (const operand of Object.values<unknown>(next)) {
        if (typeof operand !== 'object' || operand === null) continue
        Reflect.deleteProperty(operand, 'workspace')
      }
    }

    if (!upsert) return ScopeStages.asUpdate<TDoc>(next)

    // Counts the root of the path too: `$set: { 'mapa.x': 1 }` writes into
    // `mapa`, and the default `mapa: {}` in `$setOnInsert` is the path conflict
    // the driver refuses ("would create a conflict at 'mapa'").
    const written = new Set<string>()
    for (const [operator, operand] of Object.entries<unknown>(next)) {
      if (operator === '$setOnInsert') continue
      for (const key of Object.keys(ModelCast.documentOf(operand))) {
        written.add(key)
        const [root] = key.split('.')
        if (root !== undefined) written.add(root)
      }
    }
    const onInsert: Document = { createdAt: now }
    const defaults = ModelCast.castDocument(
      this.fields,
      ModelCast.applyDefaults(this.fields, {}),
    )
    for (const [key, value] of Object.entries<unknown>(defaults)) {
      if (!written.has(key)) onInsert[key] = value
    }
    // After the defaults: the `default: null` of `workspace` overwrote the
    // stamp, and the document born from the upsert fell into the installation.
    if (enforced) onInsert.workspace = enforced.value
    const setOnInsert: Document = {
      ...onInsert,
      ...ModelCast.documentOf(cast.$setOnInsert),
    }
    for (const key of Object.keys(setOnInsert)) {
      if (written.has(key)) Reflect.deleteProperty(setOnInsert, key)
    }
    next.$setOnInsert = setOnInsert
    return ScopeStages.asUpdate<TDoc>(next)
  }

  // ── Read ─────────────────────────────────────────────

  find(filter: Document = {}, options?: ReadOptions): FindCursor<WithId<TDoc>> {
    return this.raw().find(this.where(filter), {
      ...this.withHidden(options),
    })
  }

  findOne(
    filter: Document = {},
    options?: ReadOptions,
  ): Promise<WithId<TDoc> | null> {
    return this.raw().findOne(this.where(filter), {
      ...this.withHidden(options),
    })
  }

  countDocuments(
    filter: Document = {},
    options?: CountDocumentsOptions,
  ): Promise<number> {
    return this.raw().countDocuments(this.where(filter), {
      ...options,
    })
  }

  distinct(key: string, filter: Document = {}): Promise<unknown[]> {
    // The projection that hides `hidden` does not apply to `distinct`:
    // `distinct('password')` returned all the hashes of the collection.
    if (key in ModelCast.hiddenProjection(this.fields)) {
      throw new Error(`Campo oculto nao pode ser lido por distinct: ${key}`)
    }
    return this.raw().distinct(key, this.where(filter))
  }

  /**
   * The caller `$match` goes through the same cast as `find`: an id as text becomes
   * `ObjectId`, as in filters. Without it `{ _id: { $in: ids } }` with
   * strings matched zero documents silently — the page came back empty with the
   * right `total`. Only the top-level `$match`; that of a `$lookup` belongs to another
   * collection, and what wraps it is `scopeJoins` below.
   */
  aggregate<T extends Document = Document>(
    pipeline: Document[],
    options?: AggregateOptions,
  ): AggregationCursor<T> {
    const cast = pipeline.map((stage) => {
      if (!('$match' in stage)) return stage
      return {
        ...stage,
        $match: ModelCast.castFilter(
          this.fields,
          ModelCast.documentOf(stage.$match),
        ),
      }
    })
    const joined = this.scopeJoins(cast)
    const scope = this.scope()
    if (!scope) return this.raw().aggregate<T>(joined, options)
    return this.raw().aggregate<T>([{ $match: scope }, ...joined], {
      ...options,
    })
  }

  /**
   * The environment filter **inside** each stage that reads another collection.
   *
   * The scope `$match` only went in at the top of the pipeline, and the top is the collection
   * of this instance: a `$lookup` (or `$unionWith`) to a scoped
   * collection joined the installation and all environments at once, because the
   * stage does not go through any `ScopedCollection`. The join is a read
   * like any other, and must carry the same filter.
   *
   * The added `pipeline` coexists with `localField`/`foreignField` since
   * MongoDB 5.0 (the "concise syntax" of correlated subqueries): the
   * field equality still holds and the pipeline filters what it matched,
   * so the join semantics — including `localField` on a list — do not change.
   *
   * Legitimate cross-plane remains possible and remains visible on the line:
   * `unscoped().aggregate(...)`, as in the populate of a ref of another plan.
   */
  private scopeJoins(pipeline: Document[]): Document[] {
    if (this.bypass) return pipeline
    const filter = TenantScope.scopeFilter()
    if (!filter) return pipeline

    // The list is only built when there is a join in the pipeline: it scans the
    // models registry, and an aggregation without `$lookup` (most) should not pay for it.
    if (!pipeline.some((stage) => JOIN_STAGES.some((key) => key in stage))) {
      return pipeline
    }

    const scoped = new Set(ModelRegistry.scopedCollections())
    const match: Document = {
      workspace: ObjectIds.toObjectIdOrNull(filter.workspace),
    }
    return pipeline.map((stage) => ScopeStages.scopeStage(stage, scoped, match))
  }

  // ── Write ─────────────────────────────────────────────

  insertOne(doc: Document): Promise<InsertOneResult<TDoc>> {
    return this.raw().insertOne(this.stamp(doc))
  }

  insertMany(
    docs: Document[],
    options?: BulkWriteOptions,
  ): Promise<InsertManyResult<TDoc>> {
    return this.raw().insertMany(
      docs.map((doc) => this.stamp(doc)),
      options,
    )
  }

  updateOne(
    filter: Document,
    update: Document,
    options?: UpdateOptions,
  ): Promise<UpdateResult<TDoc>> {
    return this.raw().updateOne(
      this.where(filter),
      this.touch(update, options?.upsert),
      options,
    )
  }

  updateMany(
    filter: Document,
    update: Document,
    options?: UpdateOptions,
  ): Promise<UpdateResult<TDoc>> {
    return this.raw().updateMany(
      this.where(filter),
      this.touch(update, options?.upsert),
      options,
    )
  }

  replaceOne(
    filter: Document,
    replacement: Document,
    options?: ReplaceOptions,
  ): Promise<UpdateResult<TDoc> | Document> {
    // `updatedAt` as in every update: Mongoose with `timestamps` also
    // stamped it on `replaceOne`.
    return this.raw().replaceOne(
      this.where(filter),
      ScopeStages.touchedReplacement<TDoc>(
        this.prepareReplacement(replacement),
      ),
      options,
    )
  }

  deleteOne(filter: Document, options?: DeleteOptions): Promise<DeleteResult> {
    return this.raw().deleteOne(this.where(filter), {
      ...options,
    })
  }

  deleteMany(
    filter: Document = {},
    options?: DeleteOptions,
  ): Promise<DeleteResult> {
    return this.raw().deleteMany(this.where(filter), {
      ...options,
    })
  }

  findOneAndUpdate(
    filter: Document,
    update: Document,
    options: Merge<FindOneAndUpdateOptions, { includeHidden?: boolean }> = {},
  ): Promise<WithId<TDoc> | null> {
    // The same rule as `find`: an explicit caller projection also hides
    // the `hidden` (before, only the absence of a projection hid them).
    const read = this.withHidden(options)
    const { upsert, ...rest } = options
    return this.raw().findOneAndUpdate(
      this.where(filter),
      this.touch(update, upsert),
      {
        returnDocument: 'after',
        ...rest,
        upsert,
        projection: read?.projection,
      },
    )
  }

  findOneAndDelete(
    filter: Document,
    options: FindOneAndDeleteOptions = {},
  ): Promise<WithId<TDoc> | null> {
    return this.raw().findOneAndDelete(this.where(filter), {
      ...options,
    })
  }

  bulkWrite(
    operations: AnyBulkWriteOperation<TDoc>[],
    options?: BulkWriteOptions,
  ): Promise<BulkWriteResult> {
    return this.raw().bulkWrite(
      operations.map((operation) => this.scopeOperation(operation)),
      options,
    )
  }

  private scopeOperation(
    operation: AnyBulkWriteOperation<TDoc>,
  ): AnyBulkWriteOperation<TDoc> {
    if ('insertOne' in operation) {
      return {
        insertOne: {
          document: ScopeStages.asBulkInsert<TDoc>(
            this.stamp(operation.insertOne.document),
          ),
        },
      }
    }
    // The same treatment for both update branches: environment filter and
    // converted update. A closure, not a method, so as not to grow the prototype
    // the allowlist spec checks.
    const scopeUpdate = <
      M extends UpdateOneModel<TDoc> | UpdateManyModel<TDoc>,
    >(
      model: M,
    ): M => ({
      ...model,
      filter: this.where(model.filter),
      update: this.touch(model.update, model.upsert),
    })
    if ('updateOne' in operation) {
      return { updateOne: scopeUpdate(operation.updateOne) }
    }
    if ('updateMany' in operation) {
      return { updateMany: scopeUpdate(operation.updateMany) }
    }
    if ('replaceOne' in operation) {
      return {
        replaceOne: {
          ...operation.replaceOne,
          filter: this.where(operation.replaceOne.filter),
          replacement: ScopeStages.touchedReplacement<TDoc>(
            this.prepareReplacement(operation.replaceOne.replacement),
          ),
        },
      }
    }
    if ('deleteOne' in operation) {
      return {
        deleteOne: {
          ...operation.deleteOne,
          filter: this.where(operation.deleteOne.filter),
        },
      }
    }
    return {
      deleteMany: {
        ...operation.deleteMany,
        filter: this.where(operation.deleteMany.filter),
      },
    }
  }
}
