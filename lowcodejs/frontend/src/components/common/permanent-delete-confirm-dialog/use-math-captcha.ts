import React from 'react'

import { m } from '#/paraglide/messages.js'

const operationFactory = {
  add: function (a: number, b: number): { symbol: string; result: number } {
    return { symbol: '+', result: a + b }
  },
  sub: function (a: number, b: number): { symbol: string; result: number } {
    const high = Math.max(a, b)
    const low = Math.min(a, b)
    return { symbol: '-', result: high - low }
  },
} as const

type OperationKey = keyof typeof operationFactory
const OPERATION_KEYS: ReadonlyArray<OperationKey> = ['add', 'sub']

function pickInteger(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function pickOperation(): OperationKey {
  const index = Math.floor(Math.random() * OPERATION_KEYS.length)
  // `Math.random()` < 1 keeps the index inside the list: the `?? 'add'` never kicks in.
  return OPERATION_KEYS[index] ?? 'add'
}

function buildCaptcha(): { question: string; expected: number } {
  const a = pickInteger(1, 9)
  const b = pickInteger(1, 9)
  const key = pickOperation()

  // Subtraction always asks the larger minus the smaller: no negative result.
  let left = a
  let right = b
  if (key === 'sub') {
    left = Math.max(a, b)
    right = Math.min(a, b)
  }

  const { symbol, result } = operationFactory[key](left, right)
  return {
    question: m.kit_math_captcha_question({ left, symbol, right }),
    expected: result,
  }
}

export type UseMathCaptchaResult = {
  readonly question: string
  readonly expected: number
  readonly regenerate: () => void
}

export function useMathCaptcha(): UseMathCaptchaResult {
  const [state, setState] = React.useState(buildCaptcha)

  const regenerate = function (): void {
    setState(buildCaptcha())
  }

  return {
    question: state.question,
    expected: state.expected,
    regenerate,
  }
}
