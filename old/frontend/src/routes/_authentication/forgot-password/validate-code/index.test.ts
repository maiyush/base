import { isRedirect } from '@tanstack/react-router'
import { fromPartial } from '@total-typescript/shoehorn'
import { describe, expect, it } from 'vitest'

import { Route } from './index'

function enter(state: Record<string, unknown>): unknown {
  try {
    Route.options.beforeLoad?.(fromPartial({ location: { state } }))
    return null
  } catch (error) {
    return error
  }
}

describe('/forgot-password/validate-code', () => {
  it('keeps the e-mail out of the URL', () => {
    expect(Route.options.validateSearch).toBeUndefined()
  })

  it('opens with the e-mail carried in the history state', () => {
    expect(enter({ recoveryEmail: 'someone@example.com' })).toBeNull()
  })

  it('sends back to the request step without it', () => {
    expect(isRedirect(enter({}))).toBe(true)
  })

  it('runs only in the browser, where the history state exists', () => {
    expect(Route.options.ssr).toBe(false)
  })
})
