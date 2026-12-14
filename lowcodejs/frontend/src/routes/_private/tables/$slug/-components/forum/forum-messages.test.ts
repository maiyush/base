import { describe, expect, it } from 'vitest'

import type { ForumMentionAlert } from './forum-messages'
import { mentionAlertsSignature } from './forum-messages'

function alert(channelId: string, messageId: string): ForumMentionAlert {
  return { channelId, messageId, dateValue: null, dateLabel: '' }
}

describe('mentionAlertsSignature', () => {
  // The forum view compares it during render: a new `Map` with the same
  // content must give the same key, or the render loops (React #301).
  it('is the same for two maps with the same alerts', () => {
    const first = new Map([['a', [alert('a', 'm1'), alert('a', 'm2')]]])
    const second = new Map([['a', [alert('a', 'm1'), alert('a', 'm2')]]])

    expect(mentionAlertsSignature(first)).toBe(mentionAlertsSignature(second))
  })

  it('changes when an alert comes or goes', () => {
    const before = new Map([['a', [alert('a', 'm1')]]])
    const after = new Map([['a', [alert('a', 'm1'), alert('a', 'm2')]]])

    expect(mentionAlertsSignature(before)).not.toBe(
      mentionAlertsSignature(after),
    )
    expect(mentionAlertsSignature(new Map())).not.toBe(
      mentionAlertsSignature(before),
    )
  })
})
