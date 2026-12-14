/**
 * The area capability grant that migrations 53/55/58/65 did by hand,
 * with the texts of `database/data/permissions.ts`. Runs as a standalone script.
 */

import type { Collection, Document, Filter } from 'mongodb'
import { ObjectId } from 'mongodb'

import { PERMISSION_SEEDS } from '../data/permissions'

export class Capability {
  /** A permission's name and description, the same texts as the seeder. */
  static capabilityOf(slug: string): {
    slug: string
    name: string
    description: string | null
  } {
    const seed = PERMISSION_SEEDS.find((entry) => entry.slug === slug)
    if (!seed) throw new Error(`permissão ${slug} fora do seeder`)
    return { slug, name: seed.name, description: seed.description }
  }

  /**
   * Upsert of the permission by `slug` (seeder texts; `createdAt`/`trashed` only
   * on creation) and the written document, or `null` if the re-read fails.
   */
  static async ensureCapability(
    permissions: Collection<Document>,
    slug: string,
    now: Date,
  ): Promise<Document | null> {
    await permissions.updateOne(
      { slug },
      {
        $set: { ...Capability.capabilityOf(slug), updatedAt: now },
        $setOnInsert: { createdAt: now, trashed: false, trashedAt: null },
      },
      { upsert: true },
    )

    return permissions.findOne({ slug })
  }

  /**
   * Adds the permission (one id, or `{ $each: ids }`) to the filter's groups.
   * Returns how many groups changed.
   */
  static async grantCapability(
    groups: Collection<Document>,
    filter: Filter<Document>,
    permission: unknown,
    now: Date,
  ): Promise<number> {
    const result = await groups.updateMany(filter, {
      $addToSet: { permissions: permission },
      $set: { updatedAt: now },
    })
    return result.modifiedCount
  }

  /**
   * The ids come from the raw driver as ObjectId; they go through string only to dedupe,
   * and go back to ObjectId here. An id that is not valid hex is dropped -- a
   * malformed document does not bring the migration down.
   */
  static toObjectIds(ids: Iterable<string>): ObjectId[] {
    const parsed: ObjectId[] = []
    for (const id of ids) {
      if (!ObjectId.isValid(id)) continue
      parsed.push(ObjectId.createFromHexString(id))
    }
    return parsed
  }

  /** The owners and members of a password channel, as text, without repeats. */
  static channelHolders(channel: Document): Set<string> {
    const holders = new Set<string>()
    if (channel.owner) holders.add(String(channel.owner))
    if (Array.isArray(channel.members)) {
      for (const member of channel.members) holders.add(String(member))
    }
    return holders
  }
}
