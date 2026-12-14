import { describe, expect, it } from 'vitest'

import { KANBAN_ROW_MAX } from '#services/row-list/row-list.service'

import RowListService from './row-list.service'

describe('row-list > query window', () => {
  it('kanban reads from the start up to the cap, not without a limit', () => {
    // F4-12: `limit: 0` in the driver is "no limit".
    expect(RowListService.window(true, 3, 50)).toEqual({
      skip: 0,
      limit: KANBAN_ROW_MAX,
    })
  })

  it('the rest paginates by page and perPage', () => {
    expect(RowListService.window(false, 3, 50)).toEqual({
      skip: 100,
      limit: 50,
    })
  })
})
