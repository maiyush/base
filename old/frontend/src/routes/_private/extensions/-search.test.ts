import { describe, expect, it } from 'vitest'

import { validateExtensionsSearch } from './-search'

describe('validateExtensionsSearch', () => {
  it('keeps known status and view, drops unknown ones', () => {
    expect(
      validateExtensionsSearch({ status: 'enabled', view: 'table' }),
    ).toMatchObject({ status: 'enabled', view: 'table' })
    expect(validateExtensionsSearch({ status: 'x' }).status).toBeUndefined()
  })
})
