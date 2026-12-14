import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { Evaluation } from '#domain/evaluation/evaluation.entity'
import { stores } from '#tests/stores-fixtures'

import { EvaluationMemoryRepository } from './evaluation.memory.repository'
import EvaluationMongoRepository from './evaluation.mongo.repository'
import type { EvaluationRepository } from './evaluation.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): EvaluationRepository =>
    getInstanceByToken<EvaluationRepository>(EvaluationMongoRepository),
  memory: (): EvaluationRepository => new EvaluationMemoryRepository(),
} satisfies Record<string, () => EvaluationRepository>

const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'EvaluationRepository (%s)',
  (_name, make) => {
    let evaluations: EvaluationRepository

    beforeEach(async () => {
      await stores.evaluations.collection().deleteMany({})
      evaluations = make()
    })

    async function seed(user: string, value = 3): Promise<Evaluation> {
      const evaluation = Evaluation.create({
        id: evaluations.nextId(),
        user,
        value,
      })
      await evaluations.create(evaluation)
      return evaluation
    }

    it('create then findActiveByUserAmong returns the same state', async () => {
      const evaluation = await seed(ALICE, 5)

      const found = await evaluations.findActiveByUserAmong(
        [evaluation.id],
        ALICE,
      )

      expect(found?.snapshot()).toEqual({
        id: evaluation.id,
        user: ALICE,
        value: 5,
      })
    })

    it('leaves out the rating of another user', async () => {
      const evaluation = await seed(BOB)

      expect(
        await evaluations.findActiveByUserAmong([evaluation.id], ALICE),
      ).toBeNull()
    })

    it('answers the first match in the order of the ids', async () => {
      const first = await seed(ALICE, 1)
      const second = await seed(ALICE, 2)

      const found = await evaluations.findActiveByUserAmong(
        [second.id, first.id],
        ALICE,
      )

      expect(found?.id).toBe(second.id)
    })

    it('answers null for ids that do not exist', async () => {
      expect(
        await evaluations.findActiveByUserAmong(
          [new ObjectId().toHexString()],
          ALICE,
        ),
      ).toBeNull()
    })

    it('delete removes only that rating', async () => {
      const gone = await seed(ALICE)
      const kept = await seed(BOB)

      await evaluations.delete(gone.id)

      expect(
        await evaluations.findActiveByUserAmong([gone.id], ALICE),
      ).toBeNull()
      expect(
        (await evaluations.findActiveByUserAmong([kept.id], BOB))?.id,
      ).toBe(kept.id)
    })
  },
)
