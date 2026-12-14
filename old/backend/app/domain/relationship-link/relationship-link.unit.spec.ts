import { describe, expect, it } from 'vitest'

import { RelationshipLink } from './relationship-link.entity'

describe('RelationshipLink', () => {
  it('is born with the pair, the position and no metadata by default', () => {
    const link = RelationshipLink.create({
      id: 'link-1',
      relationshipId: 'definition-1',
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 2,
    })

    expect(link.snapshot()).toEqual({
      id: 'link-1',
      relationshipId: 'definition-1',
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 2,
      metadata: null,
    })
  })

  it('keeps the metadata it is given', () => {
    const link = RelationshipLink.create({
      id: 'link-1',
      relationshipId: 'definition-1',
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 0,
      metadata: { papel: 'dono' },
    })

    expect(link.snapshot().metadata).toEqual({ papel: 'dono' })
  })

  it('restores the stored state as it is', () => {
    const stored = {
      id: 'link-1',
      relationshipId: 'definition-1',
      sourceId: 'cliente-1',
      targetId: 'tag-1',
      order: 1,
      metadata: null,
    }

    expect(RelationshipLink.restore(stored).snapshot()).toEqual(stored)
  })

  describe('allows', () => {
    const one = { multiple: false, relationship: null }
    const many = { multiple: true, relationship: null }
    const free = { duplicate: false, sourceUsed: 0, targetUsed: 0 }
    const pair = { sourceId: 'cliente-1', targetId: 'tag-1' }

    it('refuses a link of a record with itself', () => {
      const result = RelationshipLink.allows(
        { sourceId: 'x', targetId: 'x', source: many, target: many },
        free,
      )
      expect(result.value).toBe('SELF_LINK')
    })

    it('refuses the same pair twice', () => {
      const result = RelationshipLink.allows(
        { ...pair, source: many, target: many },
        { ...free, duplicate: true },
      )
      expect(result.value).toBe('LINK_DUPLICATE')
    })

    it('a single side takes one link only', () => {
      expect(
        RelationshipLink.allows(
          { ...pair, source: one, target: many },
          { ...free, sourceUsed: 1 },
        ).value,
      ).toBe('SOURCE_LIMIT')
      expect(
        RelationshipLink.allows(
          { ...pair, source: many, target: one },
          { ...free, targetUsed: 1 },
        ).value,
      ).toBe('TARGET_LIMIT')
    })

    it('a multiple side stops at its max', () => {
      const capped = { multiple: true, relationship: { max: 2 } }
      expect(
        RelationshipLink.allows(
          { ...pair, source: capped, target: many },
          { ...free, sourceUsed: 2 },
        ).value,
      ).toBe('SOURCE_MAX')
      expect(
        RelationshipLink.allows(
          { ...pair, source: many, target: capped },
          { ...free, targetUsed: 2 },
        ).value,
      ).toBe('TARGET_MAX')
      expect(
        RelationshipLink.allows(
          { ...pair, source: capped, target: capped },
          { ...free, sourceUsed: 1, targetUsed: 1 },
        ).isRight(),
      ).toBe(true)
    })
  })
})
