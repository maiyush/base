import type { CollationOptions, Document, WithId } from 'mongodb'

import type { ScopedCollection } from '#repositories/shared/scoped-collection'
import { TEXT_SORT_COLLATION } from '#repositories/shared/text-collation'

/**
 * Collation of the sorted listings: Portuguese, case-insensitive (`strength: 2`;
 * accents still break ties). Without it Mongo compares byte by byte and "cloneProdutos" came
 * after "Todos". Only on sorted reads: on equality the collation would change
 * what matches (and the index that serves), and that is not what is wanted.
 */
export const TEXT_COLLATION: CollationOptions = { locale: 'pt', strength: 2 }

/** The page of a listing ordered by the **name** of a ref (`owner`, `group`). */
type RefPageInput = {
  where: Document
  /** The field holding the ref (`owner`). */
  field: string
  direction: string | number
  skip: number
  limit: number
}

/** The page sorted by a field of the ref (the owner, the group). */
export class OwnerOrder {
  /**
   * The ref names as literals for the pipeline: the ref ids that `where`
   * reaches, read by `$in` through the referenced side's own scoped collection,
   * with only `name` projected. `$lookup` would skip that collection's plane
   * filter, its database and its projection (`backend-fastify.md` §4).
   * _doc-lib/mongodb.md#crud/query/distinct
   * https://www.mongodb.com/docs/drivers/node/current/crud/query/distinct/
   * _doc-lib/mongodb.md#crud/query/project
   * https://www.mongodb.com/docs/drivers/node/current/crud/query/project/
   */
  private static async refNames<TDoc extends Document>(
    collection: ScopedCollection<TDoc>,
    refs: ScopedCollection<Document>,
    input: RefPageInput,
  ): Promise<{ ids: unknown[]; names: unknown[] }> {
    const refIds = await collection.distinct(input.field, input.where)
    if (refIds.length === 0) return { ids: [], names: [] }

    const docs = await refs
      .find({ _id: { $in: refIds } }, { projection: { name: 1 } })
      .toArray()
    return {
      ids: docs.map((doc) => doc._id),
      names: docs.map((doc): unknown => doc.name ?? null),
    }
  }

  /**
   * The page of `collection` ordered by the name of the ref `field`. The field
   * keeps the id, so `sort({ 'owner.name': 1 })` on `find` sorts nothing: the
   * names come from `refs` (`OwnerOrder.refNames`), enter the pipeline as literals
   * (`$indexOfArray` finds the ref, -1 when it is gone), and the sort runs in
   * the database with the text collation, ties broken by `_id`. Then `find`
   * brings the documents and `OwnerOrder.inOrder` restores the order.
   * https://www.mongodb.com/docs/manual/reference/operator/aggregation/indexOfArray/
   */
  static async findPageOrderedByRef<TDoc extends Document>(
    collection: ScopedCollection<TDoc>,
    refs: ScopedCollection<Document>,
    input: RefPageInput,
  ): Promise<WithId<TDoc>[]> {
    let order: 1 | -1 = 1
    if (input.direction === 'desc' || input.direction === -1) order = -1

    const { ids, names } = await OwnerOrder.refNames(collection, refs, input)
    const ordered = await collection
      .aggregate<{ _id: unknown }>(
        [
          { $match: input.where },
          {
            $addFields: {
              _refIndex: {
                $indexOfArray: [{ $literal: ids }, `$${input.field}`],
              },
            },
          },
          {
            $addFields: {
              _refName: {
                $cond: [
                  { $gte: ['$_refIndex', 0] },
                  { $arrayElemAt: [{ $literal: names }, '$_refIndex'] },
                  null,
                ],
              },
            },
          },
          { $sort: { _refName: order, _id: 1 } },
          { $skip: input.skip },
          { $limit: input.limit },
          { $project: { _id: 1 } },
        ],
        { collation: TEXT_SORT_COLLATION },
      )
      .toArray()
    const pageIds = ordered.map((doc) => doc._id)
    const docs = await collection.find({ _id: { $in: pageIds } }).toArray()
    return OwnerOrder.inOrder(pageIds, docs)
  }

  /** The documents in the order of the ids (the `find` `$in` does not preserve it). */
  static inOrder<T extends WithId<Document>>(ids: unknown[], docs: T[]): T[] {
    const byId = new Map(docs.map((doc) => [String(doc._id), doc]))
    return ids.flatMap((id) => byId.get(String(id)) ?? [])
  }
}
