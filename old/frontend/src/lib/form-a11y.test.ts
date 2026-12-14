import { describe, expect, it } from 'vitest'

import { errorId, invalidProps } from './form-a11y'

describe('errorId', () => {
  it('derives the error id from the control id', () => {
    expect(errorId('workspace-name')).toBe('workspace-name-error')
  })
})

describe('invalidProps', () => {
  it('points aria-describedby at the error while invalid', () => {
    expect(invalidProps(true, 'workspace-name')).toEqual({
      'aria-invalid': true,
      'aria-describedby': 'workspace-name-error',
    })
  })

  it('drops aria-describedby while valid, since the error is not rendered', () => {
    expect(invalidProps(false, 'workspace-name')).toEqual({
      'aria-invalid': false,
      'aria-describedby': undefined,
    })
  })
})
