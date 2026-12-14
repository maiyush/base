import { ROW_FILTER } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import FieldFilterService from '#services/field-filter/field-filter.service'
import { fromContainer } from '#tests/di-fixtures'

const service = fromContainer<FieldFilterService>(FieldFilterService)

describe('field-filter > empty', () => {
  it('text takes null, empty text and empty list', () => {
    expect(service().empty('text')).toEqual({ $in: [null, '', []] })
  })

  it('list takes null and empty list, without the empty text', () => {
    expect(service().empty('list')).toEqual({ $in: [null, []] })
  })

  it('scalar (date) takes only null', () => {
    expect(service().empty('scalar')).toEqual({ $in: [null] })
  })

  it('refIn turns the empty marker into null and empty list among the ids', () => {
    expect(service().refIn(`a,${ROW_FILTER.EMPTY}`).value).toEqual({
      $in: ['a', null, []],
    })
  })

  it('categoryIn treats the empty marker as "Sem classificação"', () => {
    expect(service().categoryIn(ROW_FILTER.EMPTY, [], false).value).toEqual({
      $in: [null, []],
    })
  })
})
