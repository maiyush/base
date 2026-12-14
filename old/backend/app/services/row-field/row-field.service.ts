import { RowValues } from '@lowcodejs/shared'
import type { QueryFilter, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import RowService from '#services/row/row.service'
import type { RowTableContext } from '#services/row/row.service'

/** The actor's vote already on the row, as the swap reads it. */
export type UserEntryPrevious = {
  readonly id: string
  /**
   * The new vote takes this one back instead of replacing it: it leaves and
   * nothing comes in (the reaction's "same type undoes"). Without it the
   * vote is always replaced.
   */
  readonly takesBack: boolean
}

/**
 * The votes of one kind (evaluation, reaction) as the swap needs them. Each
 * use-case adapts its own repository to it, so the swap knows no vote kind.
 */
export type UserEntryLedger = {
  /** The actor's live vote among `ids`, the first one in that order. */
  readonly previous: (
    ids: ReadonlyArray<string>,
  ) => Promise<UserEntryPrevious | null>
  /** Writes the new vote and answers its id. */
  readonly add: () => Promise<string>
  readonly remove: (id: string) => Promise<void>
}

export type ReplaceUserEntryInput = {
  readonly table: RowTableContext
  /** The already read row (without populate): the field keeps the vote ids. */
  readonly row: Row
  readonly rowId: string
  readonly fieldSlug: string
  readonly entries: UserEntryLedger
}

/**
 * A user vote on a field (rating, reaction), swapped on the row.
 *
 * It left `RowService` due to ISP: `field/fields/delete-category` injected the
 * 25 methods of the facade to use one. The siblings `setFieldAndSave`,
 * `addGroupItem` and `updateGroupItem` did **not** come along — they return the assembled
 * row and depend on the populate/hydration pipeline that is private to
 * `RowService`. Moving them requires extracting that pipeline first, and it is the
 * hottest path of the application (populate cache with TTL and epoch).
 */
@Service()
export default class RowFieldService {
  constructor(private readonly rowService: RowService) {}

  /**
   * One vote per user on the field (rating, reaction): swaps the previous one for the
   * new one, in the same position, and returns the written row. The vote lives in the
   * system Mongo and the row in the data tables database, with no transaction covering
   * both: if the row refuses the link, the new vote leaves, otherwise it is orphaned.
   */
  async replaceUserEntry(input: ReplaceUserEntryInput): Promise<Row> {
    const { entries } = input

    const fieldValue = input.row[input.fieldSlug]
    const existingIds = RowValues.refIds(fieldValue)

    const previous = await entries.previous(existingIds)

    let previousId: string | null = null
    if (previous) previousId = previous.id

    if (previous?.takesBack) {
      const removedId = previous.id
      const updated = await this.swapIds(
        input,
        existingIds,
        existingIds.filter((id) => id !== removedId),
      )
      await entries.remove(removedId)
      return updated
    }

    const entryId = await entries.add()

    let value = [...existingIds, entryId]
    if (previousId)
      value = existingIds.map((id) => {
        if (id === previousId) return entryId
        return id
      })

    let updated: Row
    try {
      updated = await this.swapIds(input, existingIds, value)
    } catch (error) {
      await entries.remove(entryId)
      throw error
    }
    if (previousId) await entries.remove(previousId)

    return updated
  }

  /**
   * Compare-and-set of the field: it writes only if the ids are still the ones this
   * request read (`backend.md` §4.11, #242). Two simultaneous votes of one user read
   * the same list; with a plain `$set` both passed and the user ended with two votes,
   * or an orphan one. The loser gets a unique-violation refusal (409) and the caller
   * drops the vote it had written.
   */
  private async swapIds(
    input: ReplaceUserEntryInput,
    expected: ReadonlyArray<string>,
    value: string[],
  ): Promise<Row> {
    // A field never voted on is absent or null, not an empty list.
    let current: QueryFilter[string] = [...expected]
    if (expected.length === 0) current = { $in: [null, []] }
    const updated = await this.rowService.findOneAndUpdate(
      input.table,
      { _id: input.rowId, [input.fieldSlug]: current },
      { $set: { [input.fieldSlug]: value } },
    )
    if (!updated)
      throw new WriteRefusalError({ kind: WRITE_REFUSAL.UNIQUE_VIOLATION })
    return updated
  }
}
