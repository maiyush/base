import { describe, expect, it } from 'vitest'

import { SETUP_STEPS } from '#/lib/entity'

import { SETUP_STEP_LINKS } from './setup-step-links'

describe('SETUP_STEP_LINKS', () => {
  it('sends every setup step to its own route, with no other options', () => {
    for (const step of SETUP_STEPS) {
      expect(SETUP_STEP_LINKS[step]).toEqual({ to: `/setup/${step}` })
    }
    expect(Object.keys(SETUP_STEP_LINKS).sort()).toEqual(
      [...SETUP_STEPS].sort(),
    )
  })
})
