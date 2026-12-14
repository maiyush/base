import { FIELD_TYPE, REACTION_TYPE, RowValues } from '@lowcodejs/shared'
import type { Field, Row, RowFieldItem, RowFieldValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { ObjectIds } from '#repositories/shared/object-id'
type EvaluationLike = { value?: number | null; user?: { toString(): string } }
type ReactionLike = { type?: string; user?: { toString(): string } }

@Service()
export default class RowEngagementService {
  /**
   * The vote `user` arrives populated (`{ _id, name, ... }`), and `String` of an
   * object is "[object Object]": the actor own vote never matched and
   * `_userValue`/`_userReaction` always came out `null`.
   */
  private idOf(value: unknown): string {
    return ObjectIds.idOfOrNull(value) ?? ''
  }

  /** The items of a read field; what is not a list comes out as an empty list. */
  private toFieldItems(value: RowFieldValue): Array<RowFieldItem> {
    return RowValues.items(value)
  }

  transform<T extends Row>(
    rowJson: T,
    fields: Field[],
    actorUserId?: string,
  ): T {
    const row: Row = rowJson

    for (const field of fields) {
      if (field.type === FIELD_TYPE.EVALUATION) {
        // The rating subdocuments arrive populated; what is not a
        // document does not go into the count.
        const evaluations: EvaluationLike[] = []
        for (const item of this.toFieldItems(row[field.slug])) {
          if (!RowValues.isRowDocument(item)) continue
          const value = RowValues.numberOrNull(item.value)
          evaluations.push({
            value,
            user: { toString: () => this.idOf(item.user) },
          })
        }

        const count = evaluations.length

        let average = 0
        if (count > 0) {
          const sum = evaluations.reduce((acc, e) => acc + (e.value ?? 0), 0)
          average = sum / count
        }

        let userValue: number | null = null
        if (actorUserId) {
          const userEval = evaluations.find(
            (e) => e.user?.toString() === actorUserId,
          )
          if (userEval) {
            userValue = userEval.value ?? null
          }
        }

        row[field.slug] = {
          _average: average,
          _count: count,
          _userValue: userValue,
        }
      }

      if (field.type === FIELD_TYPE.REACTION) {
        const reactions: ReactionLike[] = []
        for (const item of this.toFieldItems(row[field.slug])) {
          if (!RowValues.isRowDocument(item)) continue
          const type = RowValues.textOrNull(item.type) ?? undefined
          reactions.push({
            type,
            user: { toString: () => this.idOf(item.user) },
          })
        }

        const likeCount = reactions.filter(
          (r) => r.type === REACTION_TYPE.LIKE,
        ).length

        const unlikeCount = reactions.filter(
          (r) => r.type === REACTION_TYPE.UNLIKE,
        ).length

        let userReaction: string | null = null
        if (actorUserId) {
          const userReact = reactions.find(
            (r) => r.user?.toString() === actorUserId,
          )
          if (userReact) {
            userReaction = userReact.type ?? null
          }
        }

        row[field.slug] = {
          _likeCount: likeCount,
          _unlikeCount: unlikeCount,
          _userReaction: userReaction,
        }
      }
    }

    return rowJson
  }
}
