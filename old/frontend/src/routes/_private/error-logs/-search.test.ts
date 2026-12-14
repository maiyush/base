import { describe, expect, it } from 'vitest'

import { errorLogListParams, validateErrorLogsSearch } from './-search'

describe('validateErrorLogsSearch', () => {
  it('reads the resolved flag and the status filter', () => {
    expect(
      validateErrorLogsSearch({ resolved: 'true', statuses: '500' }),
    ).toMatchObject({ resolved: 'true', statuses: '500' })
  })
})

describe('errorLogListParams', () => {
  it('asks for open errors when the view is not the resolved one', () => {
    const params = errorLogListParams(validateErrorLogsSearch({ page: 2 }))
    // The contract takes the flag as a boolean; the querystring sends `false`.
    expect(params).toMatchObject({ page: 2, resolved: false })
  })

  it('is the same request for the same search', () => {
    const search = validateErrorLogsSearch({
      resolved: 'true',
      statuses: '500',
    })
    expect(errorLogListParams(search)).toEqual(errorLogListParams(search))
  })
})
