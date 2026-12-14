import { describe, expect, it } from 'vitest'

import { failureView } from './_shared.job'

describe('failureView', () => {
  it('keeps the four fields the status and the report show', () => {
    const failure = {
      table: 'clientes',
      sourceId: '64f0c0ffee',
      field: 'email',
      message: 'valor invalido',
    }

    expect(failureView(failure)).toEqual(failure)
  })

  it('keeps an absent source id and field as null', () => {
    const view = failureView({
      table: 'clientes',
      sourceId: null,
      field: null,
      message: 'tabela sem campos',
    })

    expect(view.sourceId).toBeNull()
    expect(view.field).toBeNull()
  })
})
