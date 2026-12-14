import { ObjectId, type Db, type Document } from 'mongodb'
import { describe, expect, it } from 'vitest'

import type { AnyModelDefinition } from '#core/define-model'
import { TenantScope } from '#core/tenant-scope'
// Both sides of a join, by the real registry: it is where the list
// of scoped collections the `$lookup` must recognize comes from.
import { USER_MODEL } from '#models/user'
import { USER_GROUP_MODEL } from '#models/user-group'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import { itemAt } from '#tests/item-fixtures'
import { argOf, type RecordedCall, recordingDb } from '#tests/unit-fixtures'

/**
 * The tenancy boundary, without Mongoose. What the `ScopedCollection` scope
 * guaranteed by hook is now guaranteed here, and must be **fail-closed**: outside
 * a scope it throws, inside the scope it filters, and only `unscoped()` — visible on the
 * line — overrides it.
 */

const WS = '507f1f77bcf86cd799439011'
/** The neighbor environment: the target a hostile payload would choose. */
const OTHER_WS = '507f1f77bcf86cd799439022'

const DEFINITION: AnyModelDefinition = {
  name: 'Thing',
  collection: 'things',
  scoped: true,
  softDelete: true,
  fields: {
    owner: { kind: 'objectId', ref: 'User' },
    name: { kind: 'string' },
  },
  indexes: [],
}

/** Driver double: every collection call becomes an entry in `calls`. */
function fakeDb(calls: RecordedCall[]): () => Db {
  return recordingDb(calls, (method) => {
    if (method === 'find' || method === 'aggregate') {
      return { toArray: async (): Promise<unknown[]> => [] }
    }
    return Promise.resolve(null)
  })
}

function workspace(): {
  _id: string
  slug: string
  dataDatabase: string
  storagePrefix: string
} {
  return { _id: WS, slug: 'ws', dataDatabase: 'x', storagePrefix: 'ws/' }
}

describe('ScopedCollection', () => {
  it('outside a scope throws instead of leaking', () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    expect(() => things.find({})).toThrow()
    expect(calls).toHaveLength(0)
  })

  it('in the environment every method carries the environment filter', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    const byName: Document = { name: 'a' }
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      things.find(byName)
      await things.findOne({})
      await things.countDocuments({})
      await things.updateOne(byName, { $set: { name: 'b' } })
      await things.updateMany({}, { $set: { name: 'b' } })
      await things.deleteOne(byName)
      await things.deleteMany({})
      await things.findOneAndUpdate(byName, { $set: { name: 'b' } })
      await things.findOneAndDelete(byName)
      await things.replaceOne(byName, { name: 'b' })
      await things.distinct('name', {})
      things.aggregate([{ $group: { _id: null } }])
    })
    expect(calls.map((call) => call.method).sort()).toEqual([
      'aggregate',
      'countDocuments',
      'deleteMany',
      'deleteOne',
      'distinct',
      'find',
      'findOne',
      'findOneAndDelete',
      'findOneAndUpdate',
      'replaceOne',
      'updateMany',
      'updateOne',
    ])
    for (const call of calls) {
      if (call.method === 'aggregate') {
        expect(itemAt(call.args, 0)[0].$match.workspace).toBeInstanceOf(
          ObjectId,
        )
        continue
      }
      let filter = call.args[0]
      if (call.method === 'distinct') filter = call.args[1]
      expect(JSON.stringify(filter)).toContain(WS)
    }
  })

  it('in the installation the filter is workspace: null, and the stamp does not come', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    await TenantScope.runInInstallationScope(async () => {
      await things.findOne({ name: 'a' })
      await things.insertOne({ name: 'a' })
    })
    expect(argOf(calls, 0)).toEqual({
      $and: [{ workspace: null }, { name: 'a' }],
    })
    expect(argOf(calls, 1).workspace).toBeNull()
  })

  it('insert stamps environment, defaults and timestamps, and converts ids', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.insertOne({ name: 'a', owner: WS })
      await things.insertMany([{ name: 'b' }])
    })
    const one = argOf(calls, 0)
    expect(String(one.workspace)).toBe(WS)
    expect(one.owner).toBeInstanceOf(ObjectId)
    expect(one.trashed).toBe(false)
    expect(one.createdAt).toBeInstanceOf(Date)
    expect(String(argOf(calls, 1)[0].workspace)).toBe(WS)
  })

  it('update gets updatedAt and the id cast', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    const byId: Document = { _id: WS }
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.updateOne(byId, { $set: { owner: WS } })
    })
    expect(JSON.stringify(argOf(calls, 0))).toContain(WS)
    const update = argOf(calls, 0, 1)
    expect(update.$set.owner).toBeInstanceOf(ObjectId)
    expect(update.$set.updatedAt).toBeInstanceOf(Date)
  })

  /**
   * `$set` of a path (`mapa.<chave>`) in an upsert. The root default
   * (`mapa: {}`) went to `$setOnInsert` because the comparison was by whole
   * key, and Mongo refuses both operators on the same path: "Updating
   * the path 'mapa' would create a conflict". Every dotted upsert on a
   * document that did not exist yet came out 500.
   */
  it('upsert with dotted $set does not repeat the root in $setOnInsert', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), {
      ...DEFINITION,
      fields: {
        ...DEFINITION.fields,
        settings: {
          kind: 'mixed',
          default: (): Record<string, unknown> => ({}),
        },
      },
    })
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.updateOne(
        { owner: WS },
        { $set: { 'settings.abc': { on: true } } },
        { upsert: true },
      )
    })
    const upsert = argOf(calls, 0, 1)
    expect(upsert.$set['settings.abc']).toEqual({ on: true })
    expect('settings' in upsert.$setOnInsert).toBe(false)
    // The rest of the defaults keep being born with the document.
    expect(upsert.$setOnInsert.trashed).toBe(false)
  })

  it('update without operator becomes $set, and upsert gets defaults in $setOnInsert', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), {
      ...DEFINITION,
      fields: { ...DEFINITION.fields, name: { kind: 'string', default: 'x' } },
    })
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.updateOne({ owner: WS }, { name: 'b' })
      await things.updateOne(
        { owner: WS },
        { $set: { owner: WS } },
        { upsert: true },
      )
    })
    expect(argOf(calls, 0, 1).$set.name).toBe('b')
    const upsert = argOf(calls, 1, 1)
    expect(upsert.$setOnInsert.name).toBe('x')
    expect(upsert.$setOnInsert.trashed).toBe(false)
    expect(upsert.$setOnInsert.createdAt).toBeInstanceOf(Date)
    expect(String(upsert.$setOnInsert.workspace)).toBe(WS)
    expect('owner' in upsert.$setOnInsert).toBe(false)
  })

  it('unfiltered does not filter, and unscoped() overrides the environment', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await things.findOne({ name: 'a' })
    })
    expect(argOf(calls, 0)).toEqual({ name: 'a' })
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.unscoped().findOne({ name: 'a' })
    })
    expect(argOf(calls, 1)).toEqual({ name: 'a' })
  })

  it('unscoped model never filters nor stamps', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), {
      ...DEFINITION,
      scoped: false,
    })
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.findOne({})
      await things.insertOne({ name: 'a' })
    })
    expect(argOf(calls, 0)).toEqual({})
    expect('workspace' in argOf(calls, 1)).toBe(false)
  })

  it('hidden stays out with and without caller projection; includeHidden brings it', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), {
      ...DEFINITION,
      scoped: false,
      fields: {
        ...DEFINITION.fields,
        secret: { kind: 'string', hidden: true },
      },
    })
    await things.findOne({})
    await things.findOne({}, { projection: { name: 1 } })
    await things.findOne({}, { projection: { owner: 0 } })
    await things.findOne({}, { includeHidden: true })
    expect(argOf(calls, 0, 1)).toEqual({ projection: { secret: 0 } })
    expect(argOf(calls, 1, 1)).toEqual({ projection: { name: 1 } })
    expect(argOf(calls, 2, 1)).toEqual({ projection: { owner: 0, secret: 0 } })
    expect(argOf(calls, 3, 1)).toEqual({})

    // An inclusion that only asked for the hidden ended up empty — and an empty projection is
    // "everything": the secret came out whole. What remains is `_id`.
    await things.findOne({}, { projection: { secret: 1 } })
    expect(argOf(calls, 4, 1)).toEqual({ projection: { _id: 1 } })

    // findOneAndUpdate with an explicit projection followed the old rule (only the
    // absence of a projection hid them).
    await things.findOneAndUpdate(
      {},
      { $set: { name: 'x' } },
      { projection: { owner: 0 } },
    )
    expect(argOf(calls, 5, 2)).toMatchObject({
      projection: { owner: 0, secret: 0 },
    })
    await things.findOneAndUpdate(
      {},
      { $set: { name: 'x' } },
      { includeHidden: true },
    )
    expect(argOf(calls, 6, 2).projection).toBeUndefined()
  })

  it('strict discards a key outside the shape on insert and on $set', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), {
      ...DEFINITION,
      scoped: false,
      strict: true,
    })
    await things.insertOne({ name: 'a', invasor: true })
    await things.updateOne({}, { $set: { name: 'b', invasor: true } })
    expect('invasor' in argOf(calls, 0)).toBe(false)
    expect(argOf(calls, 1, 1).$set).toEqual(
      expect.objectContaining({ name: 'b' }),
    )
    expect('invasor' in argOf(calls, 1, 1).$set).toBe(false)
  })

  it('every prototype method goes through the filter (allowlist)', () => {
    const wrapped = Object.getOwnPropertyNames(
      ScopedCollection.prototype,
    ).filter(
      (name) =>
        ![
          'constructor',
          'unscoped',
          'raw',
          'where',
          // private helpers, no I/O of their own
          'scope',
          'enforceWorkspace',
          'enforcedWorkspace',
          'scopeJoins',
          'stamp',
          'prepare',
          'prepareReplacement',
          'strict',
          'withHidden',
          'hiddenOrNothing',
          'session',
          'touch',
          'scopeOperation',
        ].includes(name),
    )
    expect(wrapped.sort()).toEqual(
      [
        'aggregate',
        'bulkWrite',
        'countDocuments',
        'deleteMany',
        'deleteOne',
        'distinct',
        'find',
        'findOne',
        'findOneAndDelete',
        'findOneAndUpdate',
        'insertMany',
        'insertOne',
        'replaceOne',
        'updateMany',
        'updateOne',
      ].sort(),
    )
  })

  /**
   * The Mongoose schema `strict` was the default and the switch to the driver had
   * left it on only for rows: a controller key (`routeSlug`, `actorId`)
   * ended up in Table, Field, User and Menu (5a620c838 fixed nine use-cases
   * one by one). Now it is the default of every definition; `strict: false` is a choice.
   */
  describe('strict by default', () => {
    const MIXED: AnyModelDefinition = {
      ...DEFINITION,
      fields: {
        ...DEFINITION.fields,
        settings: { kind: 'mixed', default: {} },
      },
    }

    it('discards a key outside the shape on insert and on $set', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), MIXED)
      await TenantScope.runInInstallationScope(async () => {
        await things.insertOne({ name: 'a', routeSlug: 'x', actorId: 'y' })
        await things.updateOne({}, { $set: { name: 'b', actorId: 'y' } })
      })
      const inserted = argOf(calls, 0)
      expect(inserted).not.toHaveProperty('routeSlug')
      expect(inserted).not.toHaveProperty('actorId')
      expect(inserted).toHaveProperty('name', 'a')
      expect(argOf(calls, 1, 1).$set).toEqual({
        name: 'b',
        updatedAt: expect.any(Date),
      })
    })

    it('path inside mixed stays free, as under Schema.Types.Mixed', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), MIXED)
      await TenantScope.runInInstallationScope(async () => {
        await things.updateOne({}, { $set: { 'settings.abc.enabled': true } })
      })
      expect(argOf(calls, 0, 1).$set).toHaveProperty(
        'settings.abc.enabled',
        true,
      )
    })

    it('strict: false in the definition turns it off', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        strict: false,
      })
      await TenantScope.runInInstallationScope(async () => {
        await things.insertOne({ name: 'a', extra: 1 })
      })
      expect(argOf(calls, 0)).toHaveProperty('extra', 1)
    })
  })

  it('explicit workspace: null inside the environment gets the current plan, as the plugin stamped on !workspace', async () => {
    const calls: RecordedCall[] = []
    const things = new ScopedCollection(fakeDb(calls), DEFINITION)
    await TenantScope.runWithWorkspaceScope(workspace(), async () => {
      await things.insertOne({ name: 'a', workspace: null })
    })
    expect(String(argOf(calls, 0).workspace)).toBe(WS)
  })

  /**
   * The environment is **imposed**, not accepted.
   *
   * The stamp was conditional on the document not bringing `workspace`
   * (`if (scoped && !doc.workspace)`), and `workspace` is a declared field of every
   * scoped model — `strict` lets it through. Whoever controlled the payload
   * chose the target plan and wrote into the neighbor's environment; reading
   * from there was still blocked, but the document was already planted. The same
   * door existed in the upsert `$setOnInsert` (the caller operator came
   * over the stamp), in the `$set` of an update (which **moves** an existing
   * document across plans) and in `replaceOne`.
   *
   * The legitimate door is still a single one, and does not come from the payload:
   * `runUnfilteredAcrossWorkspaces()` — maintenance, which operates the whole
   * installation and has no current plan to impose.
   */
  describe('scope imposed on write', () => {
    it('insert ignores the environment the payload chose', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runWithWorkspaceScope(workspace(), async () => {
        await things.insertOne({ name: 'a', workspace: OTHER_WS })
        await things.insertMany([{ name: 'b', workspace: OTHER_WS }])
        await things.bulkWrite([
          { insertOne: { document: { name: 'c', workspace: OTHER_WS } } },
        ])
      })
      expect(String(argOf(calls, 0).workspace)).toBe(WS)
      expect(String(argOf(calls, 1)[0].workspace)).toBe(WS)
      expect(String(argOf(calls, 2)[0].insertOne.document.workspace)).toBe(WS)
    })

    it('in the installation the payload does not choose the environment either', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runInInstallationScope(async () => {
        await things.insertOne({ name: 'a', workspace: OTHER_WS })
      })
      expect(argOf(calls, 0).workspace).toBeNull()
    })

    it('upsert stamps over the caller $setOnInsert', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runWithWorkspaceScope(workspace(), async () => {
        await things.updateOne(
          { name: 'a' },
          { $set: { name: 'b' }, $setOnInsert: { workspace: OTHER_WS } },
          { upsert: true },
        )
      })
      expect(String(argOf(calls, 0, 1).$setOnInsert.workspace)).toBe(WS)
    })

    it('update does not move the document across plans, neither by $set nor by $unset', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runWithWorkspaceScope(workspace(), async () => {
        await things.updateOne(
          { name: 'a' },
          { $set: { name: 'b', workspace: OTHER_WS } },
        )
        await things.updateMany({}, { $unset: { workspace: '' } })
        await things.findOneAndUpdate(
          { name: 'a' },
          { $set: { workspace: OTHER_WS } },
        )
      })
      expect('workspace' in argOf(calls, 0, 1).$set).toBe(false)
      expect(argOf(calls, 0, 1).$set.name).toBe('b')
      expect('workspace' in argOf(calls, 1, 1).$unset).toBe(false)
      expect('workspace' in argOf(calls, 2, 1).$set).toBe(false)
    })

    it('replaceOne replaces inside the plan, not outside it', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runWithWorkspaceScope(workspace(), async () => {
        await things.replaceOne(
          { name: 'a' },
          { name: 'b', workspace: OTHER_WS },
        )
        // Without `workspace` the replacement erased the field: the document fell into the
        // installation, visible to whoever operates the installation and invisible in the
        // environment it came from.
        await things.replaceOne({ name: 'a' }, { name: 'c' })
      })
      expect(String(argOf(calls, 0, 1).workspace)).toBe(WS)
      expect(String(argOf(calls, 1, 1).workspace)).toBe(WS)
    })

    it('in maintenance the writer chooses the plan — the explicit door (write)', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
        await things.insertOne({ name: 'a', workspace: OTHER_WS })
        await things.updateOne({ name: 'a' }, { $set: { workspace: OTHER_WS } })
      })
      expect(String(argOf(calls, 0).workspace)).toBe(OTHER_WS)
      expect(String(argOf(calls, 1, 1).$set.workspace)).toBe(OTHER_WS)
    })
  })

  /**
   * The scope `$match` only went in at the top of the pipeline, and the top is the collection
   * of this instance. A `$lookup` to a scoped collection joined the
   * installation and all environments at once — the stage does not go through
   * any `ScopedCollection`, so there was no filter anywhere in it.
   */
  describe('scope inside the join', () => {
    const ESCOPADA = USER_GROUP_MODEL.collection
    const WITHOUT_SCOPE = USER_MODEL.collection

    function lookup(from: string): Document {
      return {
        $lookup: {
          from,
          localField: 'group',
          foreignField: '_id',
          as: '_ref',
        },
      }
    }

    function pipelineOf(call: RecordedCall): Document[] {
      // The top-level scope `$match` goes in front when the collection itself
      // is scoped; in the cases below the source one is not.
      const [pipeline] = call.args
      if (!Array.isArray(pipeline)) throw new Error('aggregate sem pipeline')
      return pipeline
    }

    it('lookup on a scoped collection gets the environment filter', async () => {
      const calls: RecordedCall[] = []
      const users = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        scoped: false,
        collection: WITHOUT_SCOPE,
      })
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        users.aggregate([lookup(ESCOPADA), { $project: { _id: 1 } }])
      })
      const stage = itemAt(pipelineOf(itemAt(calls, 0)), 0).$lookup
      expect(String(stage.pipeline[0].$match.workspace)).toBe(WS)
      // The 5.0 "concise syntax": the pipeline filters what the equality matched,
      // so the join condition stays where it was.
      expect(stage.localField).toBe('group')
      expect(stage.foreignField).toBe('_id')
    })

    it('lookup on an unscoped collection stays as it was', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        things.aggregate([lookup(WITHOUT_SCOPE)])
      })
      // The first stage is the top-level scope `$match`; the join comes after.
      expect(
        itemAt(pipelineOf(itemAt(calls, 0)), 1).$lookup.pipeline,
      ).toBeUndefined()
    })

    it('a join hidden inside $facet also carries the filter', async () => {
      const calls: RecordedCall[] = []
      const users = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        scoped: false,
        collection: WITHOUT_SCOPE,
      })
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        users.aggregate([{ $facet: { ramo: [lookup(ESCOPADA)] } }])
      })
      const stage = itemAt(pipelineOf(itemAt(calls, 0)), 0).$facet.ramo[0]
        .$lookup
      expect(String(stage.pipeline[0].$match.workspace)).toBe(WS)
    })

    it('in the installation the join filters by workspace: null, like every read', async () => {
      const calls: RecordedCall[] = []
      const users = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        scoped: false,
        collection: WITHOUT_SCOPE,
      })
      await TenantScope.runInInstallationScope(() => {
        users.aggregate([lookup(ESCOPADA)])
      })
      expect(
        itemAt(pipelineOf(itemAt(calls, 0)), 0).$lookup.pipeline[0].$match,
      ).toEqual({
        workspace: null,
      })
    })

    /**
     * `$graphLookup` reads another collection (or its own) recursively and has no
     * `pipeline`: the filter goes in through `restrictSearchWithMatch`. Without it the
     * menu tree of one environment descended through the children of another plan.
     */
    function graph(from: string, restrict?: Document): Document {
      const stage: Document = {
        from,
        startWith: '$_id',
        connectFromField: '_id',
        connectToField: 'parent',
        as: 'descendants',
      }
      if (restrict) stage.restrictSearchWithMatch = restrict
      return { $graphLookup: stage }
    }

    it('graphLookup on a scoped collection restricts the search to the environment', async () => {
      const calls: RecordedCall[] = []
      const users = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        scoped: false,
        collection: WITHOUT_SCOPE,
      })
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        users.aggregate([graph(ESCOPADA)])
      })
      const stage = itemAt(pipelineOf(itemAt(calls, 0)), 0).$graphLookup
      expect(String(stage.restrictSearchWithMatch.workspace)).toBe(WS)
      expect(stage.connectToField).toBe('parent')
    })

    it('graphLookup adds the environment filter to the caller restrictSearchWithMatch', async () => {
      const calls: RecordedCall[] = []
      const users = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        scoped: false,
        collection: WITHOUT_SCOPE,
      })
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        users.aggregate([graph(ESCOPADA, { trashed: false })])
      })
      const restrict = itemAt(pipelineOf(itemAt(calls, 0)), 0).$graphLookup
        .restrictSearchWithMatch
      expect(restrict.$and[0]).toEqual({ trashed: false })
      expect(String(restrict.$and[1].workspace)).toBe(WS)
    })

    it('graphLookup on an unscoped collection stays as it was', async () => {
      const calls: RecordedCall[] = []
      const things = new ScopedCollection(fakeDb(calls), DEFINITION)
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        things.aggregate([graph(WITHOUT_SCOPE)])
      })
      expect(
        itemAt(pipelineOf(itemAt(calls, 0)), 1).$graphLookup
          .restrictSearchWithMatch,
      ).toBeUndefined()
    })

    it('unscoped() and maintenance can still cross the plan', async () => {
      const calls: RecordedCall[] = []
      const users = new ScopedCollection(fakeDb(calls), {
        ...DEFINITION,
        scoped: false,
        collection: WITHOUT_SCOPE,
      })
      await TenantScope.runWithWorkspaceScope(workspace(), () => {
        users.unscoped().aggregate([lookup(ESCOPADA)])
      })
      await TenantScope.runUnfilteredAcrossWorkspaces(() => {
        users.aggregate([lookup(ESCOPADA)])
      })
      expect(
        itemAt(pipelineOf(itemAt(calls, 0)), 0).$lookup.pipeline,
      ).toBeUndefined()
      expect(
        itemAt(pipelineOf(itemAt(calls, 1)), 0).$lookup.pipeline,
      ).toBeUndefined()
    })
  })
})
