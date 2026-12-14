import { describe, expect, it } from 'vitest'

import type { WorkspaceRelationshipLinkResponse } from '@lowcodejs/shared'

import { otherIdOf } from './relationship-rows-inline'

function link(
  sourceId: string,
  targetId: string,
): WorkspaceRelationshipLinkResponse {
  return {
    _id: 'l1',
    relationshipId: 'r1',
    sourceId,
    targetId,
    order: 0,
    metadata: null,
    createdAt: '',
    updatedAt: '',
  }
}

describe('relationship-rows-inline helpers', () => {
  it('otherIdOf returns target on the source side and source on the target side', () => {
    expect(otherIdOf(link('a', 'b'), 'source')).toBe('b')
    expect(otherIdOf(link('a', 'b'), 'target')).toBe('a')
  })
})
