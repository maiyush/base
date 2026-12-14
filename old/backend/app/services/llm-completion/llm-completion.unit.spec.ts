import { describe, expect, it } from 'vitest'

import { LlmCompletionContract } from './llm-completion.contract'
import { LlmCompletionFake } from './llm-completion.fake'

describe('LlmCompletionFake', () => {
  it('honors the contract: it is an LlmCompletionContract', () => {
    expect(new LlmCompletionFake()).toBeInstanceOf(LlmCompletionContract)
  })

  it('keeps the question and answers the fixed text', async () => {
    const llm = LlmCompletionFake.answering('{"ok":true}')

    const answer = await llm.complete({ system: 'json', user: 'leia' })

    expect(answer).toEqual({ kind: 'text', text: '{"ok":true}' })
    expect(llm.asked).toEqual([{ system: 'json', user: 'leia' }])
  })

  it('answers AI disabled or the provider failure when asked', async () => {
    const off = new LlmCompletionFake({ kind: 'not-configured' })
    const failed = new LlmCompletionFake({ kind: 'failed' })

    expect(await off.complete({ system: '', user: '' })).toEqual({
      kind: 'not-configured',
    })
    expect(await failed.complete({ system: '', user: '' })).toEqual({
      kind: 'failed',
    })
  })
})
