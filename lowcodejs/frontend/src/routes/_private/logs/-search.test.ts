import { describe, expect, it } from 'vitest'

import { logListParams, validateLogsSearch } from './-search'

describe('logListParams', () => {
  it('keeps page, filters and the known sort keys', () => {
    const params = logListParams(
      validateLogsSearch({
        page: 3,
        actions: 'UPDATE',
        'order-user': 'asc',
      }),
    )
    expect(params).toMatchObject({
      page: 3,
      actions: 'UPDATE',
      'order-user': 'asc',
    })
  })
})
