import { describe, expect, it } from 'vitest'

import ChatSocketService from '#services/chat-socket/chat-socket.service'
import type { LlmChatMessage } from '#services/llm-completion/llm-completion.contract'
import { fromContainer } from '#tests/di-fixtures'

const subject = fromContainer<ChatSocketService>(ChatSocketService)

/**
 * F5-08: the client history already had a cap, but each turn piles the
 * question, the answer and the tool results into the same array, which goes
 * whole to the provider on every message.
 */
function turns(count: number): Array<LlmChatMessage> {
  const messages: Array<LlmChatMessage> = [
    { role: 'system', content: 'prompt' },
  ]
  for (let index = 0; index < count; index++) {
    messages.push({ role: 'user', content: `pergunta ${index}` })
    messages.push({
      role: 'assistant',
      content: '',
      tool_calls: [
        {
          id: `t${index}`,
          type: 'function',
          function: { name: 'x', arguments: '{}' },
        },
      ],
    })
    messages.push({ role: 'tool', tool_call_id: `t${index}`, content: 'ok' })
    messages.push({ role: 'assistant', content: `resposta ${index}` })
  }
  return messages
}

describe('chat: connection conversation cap', () => {
  it('cuts the oldest and keeps the system one', () => {
    const messages = turns(500)

    subject().trimConversation(messages)

    expect(messages[0]).toEqual({ role: 'system', content: 'prompt' })
    expect(messages.length - 1).toBeLessThanOrEqual(200)
    expect(messages.at(-1)).toEqual({
      role: 'assistant',
      content: 'resposta 499',
    })
  })

  it('the cut starts at a user message', () => {
    const messages = turns(500)

    subject().trimConversation(messages)

    expect(messages[1]?.role).toBe('user')
  })

  it('does not touch the conversation below the cap', () => {
    const messages = turns(10)

    subject().trimConversation(messages)

    expect(messages).toHaveLength(41)
  })
})
