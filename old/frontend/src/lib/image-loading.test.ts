import { describe, expect, it } from 'vitest'

import { IMAGE_LOADING } from './image-loading'

describe('IMAGE_LOADING', () => {
  it('never lazy-loads the LCP image and fetches it first', () => {
    expect(IMAGE_LOADING.lcp).toMatchObject({
      loading: 'eager',
      fetchPriority: 'high',
    })
  })

  it('lazy-loads what can sit below the fold', () => {
    expect(IMAGE_LOADING.fold.loading).toBe('lazy')
  })

  it('keeps images visible on arrival eager at normal priority', () => {
    expect(IMAGE_LOADING.top).toMatchObject({
      loading: 'eager',
      fetchPriority: 'auto',
    })
  })
})
