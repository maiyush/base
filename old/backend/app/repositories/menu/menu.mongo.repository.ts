import { SearchPattern } from '@lowcodejs/shared'
import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type { Menu as MenuRecord, QueryFilter } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import { ObjectId, type Document, type WithId } from 'mongodb'

import { Menu } from '#domain/menu/menu.entity'
import { MENU_MODEL } from '#models/menu'
import { USER_MODEL } from '#models/user'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { ObjectIds } from '#repositories/shared/object-id'
import { OwnerOrder } from '#repositories/shared/owner-order'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import {
  TEXT_SORT_COLLATION,
  TextCollation,
} from '#repositories/shared/text-collation'

import type {
  MenuListCriteria,
  MenuPageCriteria,
  MenuPlacement,
  MenuSortDirection,
} from './menu.repository'
import { MenuRepository } from './menu.repository'

/**
 * The `menus` collection of the current workspace, with the owner loaded the
 * way every response brings it. Private to the repository: nothing outside
 * sees the collection (`backend-fastify.md` §4).
 */
class MenuDocuments extends MongoDocuments<MenuRecord> {
  constructor() {
    super(Database.systemDb, MENU_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)
    await RefLoader.loadRefs(docs, 'owner', users, USER_REF_PROJECTION)
  }
}

@Service()
export default class MenuMongoRepository extends MenuRepository {
  private readonly documents = new MenuDocuments()

  private collection(): ScopedCollection {
    return this.documents.collection()
  }

  nextId(): string {
    return new ObjectId().toHexString()
  }

  async findActiveById(id: string): Promise<Menu | null> {
    return this.one({ _id: id, trashed: false })
  }

  async findTrashedById(id: string): Promise<Menu | null> {
    return this.one({ _id: id, trashed: true })
  }

  async findActiveBySlug(slug: string): Promise<Menu | null> {
    return this.one({ slug, trashed: false })
  }

  async findActiveByIds(ids: ReadonlyArray<string>): Promise<Menu[]> {
    return this.many({ _id: { $in: [...ids] }, trashed: false })
  }

  async findTrashedByIds(ids: ReadonlyArray<string>): Promise<Menu[]> {
    return this.many({ _id: { $in: [...ids] }, trashed: true })
  }

  async listTrashed(): Promise<Menu[]> {
    return this.many({ trashed: true })
  }

  async listActiveChildren(parent: string | null): Promise<Menu[]> {
    return this.many({ parent, trashed: false }, { order: 'asc', name: 'asc' })
  }

  async countActiveChildren(parent: string | null): Promise<number> {
    return this.collection().countDocuments({ parent, trashed: false })
  }

  async hasActiveChildren(id: string): Promise<boolean> {
    return (await this.countActiveChildren(id)) > 0
  }

  async descendantIds(id: string): Promise<string[]> {
    const result = await this.collection()
      .aggregate<{ descendants: ObjectId[] }>([
        { $match: { _id: ObjectIds.toObjectId(id) } },
        {
          $graphLookup: {
            from: MENU_MODEL.collection,
            startWith: '$_id',
            connectFromField: '_id',
            connectToField: 'parent',
            as: 'descendants',
          },
        },
        { $project: { descendants: '$descendants._id' } },
      ])
      .toArray()

    const [first] = result
    if (!first?.descendants) return []

    return first.descendants.map((descendant) => descendant.toHexString())
  }

  async parentsOfActive(): Promise<Map<string, string | null>> {
    const docs = await this.collection()
      .find({ trashed: false }, { projection: { parent: 1 } })
      .toArray()
    const parents = new Map<string, string | null>()
    for (const doc of docs) {
      let parent: string | null = null
      if (doc.parent != null) parent = String(doc.parent)
      parents.set(doc._id.toString(), parent)
    }
    return parents
  }

  async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const taken = await this.collection().findOne({ slug, trashed: false })
    return Boolean(taken) && taken?._id.toString() !== exceptId
  }

  async create(menu: Menu): Promise<void> {
    await this.collection().insertOne({
      _id: ObjectIds.toObjectId(menu.id),
      ...this.toDocument(menu),
      owner: ObjectIds.toObjectIdOrNull(menu.snapshot().owner),
    })
    await this.demoteOtherInitial(menu)
  }

  async save(menu: Menu): Promise<void> {
    await this.collection().updateOne(
      { _id: menu.id },
      { $set: this.toDocument(menu) },
    )
    await this.demoteOtherInitial(menu)
  }

  async shiftChildren(
    parent: string | null,
    from: number,
    by: number,
  ): Promise<void> {
    await this.collection().updateMany(
      { parent, trashed: false, order: { $gte: from } },
      { $inc: { order: by } },
    )
  }

  async place(placements: ReadonlyArray<MenuPlacement>): Promise<void> {
    for (const placement of placements) {
      const set: Document = { order: placement.order }
      if (placement.parent !== undefined) set.parent = placement.parent
      await this.collection().updateOne({ _id: placement.id }, { $set: set })
    }
  }

  async trashSubtrees(ids: ReadonlyArray<string>, at: Date): Promise<number> {
    const targets = new Set<string>(ids)
    for (const id of ids)
      for (const descendant of await this.descendantIds(id))
        targets.add(descendant)
    return this.trashMany([...targets], at)
  }

  private async trashMany(
    ids: ReadonlyArray<string>,
    at: Date,
  ): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().updateMany(
      { _id: { $in: [...ids] }, trashed: false },
      { $set: { trashed: true, trashedAt: at } },
    )
    return result.modifiedCount
  }

  async restore(ids: ReadonlyArray<string>): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().updateMany(
      { _id: { $in: [...ids] }, trashed: true },
      { $set: { trashed: false, trashedAt: null } },
    )
    return result.modifiedCount
  }

  async delete(ids: ReadonlyArray<string>): Promise<number> {
    if (ids.length === 0) return 0
    const result = await this.collection().deleteMany({
      _id: { $in: [...ids] },
    })
    return result.deletedCount
  }

  async detail(id: string): Promise<MenuRecord | null> {
    return this.documents.read({ _id: id })
  }

  async listActiveView(): Promise<MenuRecord[]> {
    return this.documents.list(
      { trashed: false },
      {
        sort: { order: 'asc', name: 'asc' },
        // Position ties break by name: text, case-insensitive.
        collation: TEXT_SORT_COLLATION,
      },
    )
  }

  async listActiveChildrenView(parent: string): Promise<MenuRecord[]> {
    return this.documents.list(
      { parent, trashed: false },
      { sort: { order: 'asc' } },
    )
  }

  async findActivePage(slug: string): Promise<MenuRecord | null> {
    // Only a PAGE item: the slug of a TABLE or EXTERNAL item is not a page.
    return this.documents.read({
      slug,
      type: MENU_ITEM_TYPE.PAGE,
      trashed: false,
    })
  }

  async listMatching(
    criteria: MenuListCriteria,
    direction: MenuSortDirection,
  ): Promise<MenuRecord[]> {
    return this.documents.list(this.listFilter(criteria), {
      sort: { order: direction },
    })
  }

  async pageMatching(criteria: MenuPageCriteria): Promise<MenuRecord[]> {
    const where = this.listFilter(criteria)
    const ownerName = criteria.sort['owner.name']
    // `owner` is a reference: its name sorts through the users, by `$in`.
    if (ownerName) {
      const docs = await OwnerOrder.findPageOrderedByRef(
        this.collection(),
        new ScopedCollection(Database.systemDb, USER_MODEL),
        {
          where,
          field: 'owner',
          direction: ownerName,
          skip: criteria.skip,
          limit: criteria.limit,
        },
      )
      return this.documents.toEntities(docs)
    }

    return this.documents.list(where, {
      sort: { ...criteria.sort },
      collation: TextCollation.textSortCollation(criteria.sort),
      skip: criteria.skip,
      limit: criteria.limit,
    })
  }

  async countMatching(criteria: MenuListCriteria): Promise<number> {
    return this.collection().countDocuments(this.listFilter(criteria))
  }

  async findManyByIds(ids: ReadonlyArray<string>): Promise<MenuRecord[]> {
    return this.documents.findManyByIds([...ids])
  }

  async namesByIds(ids: ReadonlyArray<string>): Promise<Map<string, string>> {
    const names = new Map<string, string>()
    const unique = [...new Set(ids)]
    if (unique.length === 0) return names

    const docs = await this.collection()
      .find({ _id: { $in: unique } }, { projection: { name: 1 } })
      .toArray()
    for (const doc of docs) {
      if (typeof doc.name === 'string') names.set(doc._id.toString(), doc.name)
    }
    return names
  }

  /** Without explicit `trashed`, the trash stays out; `search` matches name or slug. */
  private listFilter(criteria: MenuListCriteria): QueryFilter {
    const where: QueryFilter = { trashed: criteria.trashed }

    if (criteria.search) {
      const term = SearchPattern.normalize(criteria.search)
      where.$or = [
        { name: { $regex: term, $options: 'i' } },
        { slug: { $regex: term, $options: 'i' } },
      ]
    }

    return where
  }

  /**
   * The initial page is exclusive per workspace: marking one unmarks the
   * others. The item becomes initial first, then the others drop: the
   * use-cases run both writes in one transaction (decision #53); outside one,
   * the window between them has two initial pages, which the reading resolves
   * by the most recent, never zero.
   */
  private async demoteOtherInitial(menu: Menu): Promise<void> {
    if (!menu.snapshot().isInitial) return
    await this.collection().updateMany(
      { _id: { $ne: menu.id }, isInitial: true },
      { $set: { isInitial: false } },
    )
  }

  private async one(filter: Document): Promise<Menu | null> {
    const doc = await this.collection().findOne(filter)
    if (!doc) return null
    return this.toEntity(doc)
  }

  private async many(
    filter: Document,
    sort?: Readonly<Record<string, MenuSortDirection>>,
  ): Promise<Menu[]> {
    const docs = await this.collection()
      .find(filter, { sort: { ...sort } })
      .toArray()
    return docs.map((doc) => this.toEntity(doc))
  }

  private toEntity(doc: WithId<Document>): Menu {
    const item = this.documents.entity(doc)
    let owner: string | null = null
    if (typeof item.owner === 'string') owner = item.owner
    // The stored subdocument carries its own `_id`; the entity keeps the ref.
    let extension: Menu['extension'] = null
    if (item.extension)
      extension = {
        pkg: item.extension.pkg,
        extensionId: item.extension.extensionId,
      }
    return Menu.restore({
      id: item._id,
      name: item.name,
      slug: item.slug,
      type: item.type,
      table: item.table,
      parent: item.parent,
      url: item.url,
      html: item.html,
      icon: item.icon,
      owner,
      order: item.order,
      isInitial: item.isInitial,
      extension,
      visibility: item.visibility ?? null,
      trashed: item.trashed,
      trashedAt: item.trashedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })
  }

  /** The state the item writes; id, owner and stamps are not rewritten. */
  private toDocument(menu: Menu): Document {
    const state = menu.snapshot()
    return {
      name: state.name,
      slug: state.slug,
      type: state.type,
      table: state.table,
      parent: state.parent,
      url: state.url,
      html: state.html,
      icon: state.icon,
      order: state.order,
      isInitial: state.isInitial,
      extension: state.extension,
      visibility: state.visibility,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
    }
  }
}
