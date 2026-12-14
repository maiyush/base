import { describe, expect, it } from 'vitest'

import { Left, Right, left, right } from './either.js'
import type { Either } from './either.js'

describe('Either', () => {
  it('left carries the failure and narrows to Left', () => {
    const result: Either<string, number> = left('not-found')

    expect(result).toBeInstanceOf(Left)
    expect(result.isLeft()).toBe(true)
    expect(result.isRight()).toBe(false)
    expect(result.value).toBe('not-found')
  })

  it('right carries the success and narrows to Right', () => {
    const result: Either<string, number> = right(42)

    expect(result).toBeInstanceOf(Right)
    expect(result.isRight()).toBe(true)
    expect(result.isLeft()).toBe(false)
    expect(result.value).toBe(42)
  })

  it('isRight narrows to the success type', () => {
    const result: Either<string, number> = right(21)

    expect(result.isRight() && result.value * 2).toBe(42)
  })
})
