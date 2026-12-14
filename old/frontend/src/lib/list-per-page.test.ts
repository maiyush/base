import { QueryClient } from '@tanstack/react-query'
import { isRedirect } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'

import { redirectToPerPageOverride } from './list-per-page'

/**
 * The block the five lists repeated in `beforeLoad`. The case that matters
 * is the one that does not redirect: without it, `beforeLoad` re-entered and spun on 307
 * (ERR_TOO_MANY_REDIRECTS).
 */

function clientWithPerPage(perPage: unknown): QueryClient {
  const client = new QueryClient()
  client.setQueryData(queryKeys.settings.all, {
    PAGINATION_PER_PAGE: perPage,
  })
  return client
}

function thrownBy(fn: () => void): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }
  return undefined
}

describe('redirectToPerPageOverride', () => {
  it('does nothing when the URL already chose the perPage', () => {
    const client = clientWithPerPage(25)

    const thrown = thrownBy(() =>
      redirectToPerPageOverride(client, { searchStr: '?perPage=10' }, '/users'),
    )

    expect(thrown).toBeUndefined()
  })

  it('does nothing when the Setting has no useful value', () => {
    for (const perPage of [undefined, 0, -1, 'x', 50]) {
      const client = clientWithPerPage(perPage)

      const thrown = thrownBy(() =>
        redirectToPerPageOverride(client, { searchStr: '' }, '/logs'),
      )

      expect(thrown).toBeUndefined()
    }
  })

  it('redirects to the Setting perPage, with replace', () => {
    const client = clientWithPerPage(25)

    const thrown = thrownBy(() =>
      redirectToPerPageOverride(client, { searchStr: '?page=2' }, '/groups'),
    )

    expect(isRedirect(thrown)).toBe(true)
    if (!isRedirect(thrown)) return
    expect(thrown.options.to).toBe('/groups')
    expect(thrown.options.replace).toBe(true)

    const search = thrown.options.search
    expect(typeof search).toBe('function')
    if (typeof search !== 'function') return
    expect(search({ page: 2 })).toEqual({ page: 2, perPage: 25 })
  })
})
