import { describe, expect, it } from 'vitest'

import {
  CHAT_HISTORY_MAX,
  chatHistoryKey,
  toStoredMessages,
} from './chat-history'

describe('chat-history', () => {
  it('each workspace has its own key', () => {
    expect(chatHistoryKey('ws-a')).not.toBe(chatHistoryKey('ws-b'))
    expect(chatHistoryKey('')).toBe('lowcodejs:chat-history:v1:installation')
  })

  it('the attachment goes without the file and without the extracted text', () => {
    const [stored] = toStoredMessages([
      {
        id: '1',
        file: {
          type: 'image',
          filename: 'foto.png',
          data_uri: 'data:image/png;base64,AAAA',
          extracted_text: 'x',
        },
      },
    ])
    if (!stored) throw new Error('toStoredMessages nao devolveu a mensagem')

    expect(stored.file).toEqual({ type: 'image', filename: 'foto.png' })
  })

  it('keeps only the last messages', () => {
    const many = Array.from({ length: CHAT_HISTORY_MAX + 5 }, (_, i) => ({
      id: i,
      file: undefined,
    }))
    const stored = toStoredMessages(many)

    expect(stored).toHaveLength(CHAT_HISTORY_MAX)
    expect(stored[0]).toEqual({ id: 5 })
  })
})
