import { REACTION_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import type { ReactionType } from '#domain/reaction/reaction.entity'
import { Reaction } from '#domain/reaction/reaction.entity'
import { stores } from '#tests/stores-fixtures'

import { ReactionMemoryRepository } from './reaction.memory.repository'
import ReactionMongoRepository from './reaction.mongo.repository'
import type { ReactionRepository } from './reaction.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ReactionRepository =>
    getInstanceByToken<ReactionRepository>(ReactionMongoRepository),
  memory: (): ReactionRepository => new ReactionMemoryRepository(),
} satisfies Record<string, () => ReactionRepository>

const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ReactionRepository (%s)',
  (_name, make) => {
    let reactions: ReactionRepository

    beforeEach(async () => {
      await stores.reactions.collection().deleteMany({})
      reactions = make()
    })

    async function seed(
      user: string,
      type: ReactionType = REACTION_TYPE.LIKE,
    ): Promise<Reaction> {
      const reaction = Reaction.create({ id: reactions.nextId(), user, type })
      await reactions.create(reaction)
      return reaction
    }

    it('create then findActiveByUserAmong returns the same state', async () => {
      const reaction = await seed(ALICE, REACTION_TYPE.UNLIKE)

      const found = await reactions.findActiveByUserAmong([reaction.id], ALICE)

      expect(found?.snapshot()).toEqual({
        id: reaction.id,
        user: ALICE,
        type: REACTION_TYPE.UNLIKE,
      })
    })

    it('leaves out the reaction of another user', async () => {
      const reaction = await seed(BOB)

      expect(
        await reactions.findActiveByUserAmong([reaction.id], ALICE),
      ).toBeNull()
    })

    it('answers the first match in the order of the ids', async () => {
      const first = await seed(ALICE, REACTION_TYPE.LIKE)
      const second = await seed(ALICE, REACTION_TYPE.UNLIKE)

      const found = await reactions.findActiveByUserAmong(
        [second.id, first.id],
        ALICE,
      )

      expect(found?.id).toBe(second.id)
    })

    it('answers null for ids that do not exist', async () => {
      expect(
        await reactions.findActiveByUserAmong(
          [new ObjectId().toHexString()],
          ALICE,
        ),
      ).toBeNull()
    })

    it('delete removes only that reaction', async () => {
      const gone = await seed(ALICE)
      const kept = await seed(BOB)

      await reactions.delete(gone.id)

      expect(await reactions.findActiveByUserAmong([gone.id], ALICE)).toBeNull()
      expect((await reactions.findActiveByUserAmong([kept.id], BOB))?.id).toBe(
        kept.id,
      )
    })
  },
)
