import { TABLE_STYLE, AI_ACCESS_SCOPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { AiAccessIssueInput } from './ai-access.entity'
import { AiAccess } from './ai-access.entity'

const NOW = new Date('2026-10-16T12:00:00Z')
const EXPIRES = new Date('2027-01-14T12:00:00Z')

function input(
  overrides: Partial<AiAccessIssueInput> = {},
): AiAccessIssueInput {
  return {
    id: 'access-1',
    user: 'user-1',
    table: { id: 'table-1', trashed: false, style: TABLE_STYLE.KANBAN },
    label: 'Claude no board',
    tokenHash: 'a'.repeat(64),
    tokenPrefix: 'lcj_abcdef',
    expiresAt: EXPIRES,
    createdBy: 'user-1',
    ...overrides,
  }
}

function issued(overrides: Partial<AiAccessIssueInput> = {}): AiAccess {
  const created = AiAccess.issue(input(overrides))
  if (created.isLeft()) throw new Error(created.value.code)
  return created.value
}

describe('AiAccess.issue', () => {
  it('is born live, unused, unrevoked, on the board it was issued for', () => {
    expect(issued().snapshot()).toMatchObject({
      id: 'access-1',
      user: 'user-1',
      table: 'table-1',
      label: 'Claude no board',
      tokenHash: 'a'.repeat(64),
      tokenPrefix: 'lcj_abcdef',
      expiresAt: EXPIRES,
      revokedAt: null,
      lastUsedAt: null,
      usageCount: 0,
      createdBy: 'user-1',
      trashed: false,
    })
  })

  it('is born with the read and write scopes and no removal scope', () => {
    expect(issued().snapshot().scopes).toEqual([
      AI_ACCESS_SCOPE.KANBAN_READ,
      AI_ACCESS_SCOPE.KANBAN_WRITE,
    ])
    // The absence of a removal value in the enum is the guarantee: if someone
    // adds one, this test says so.
    expect(Object.values(AI_ACCESS_SCOPE)).toEqual([
      'KANBAN_READ',
      'KANBAN_WRITE',
    ])
  })

  it('refuses a trashed board', () => {
    const result = AiAccess.issue(
      input({
        table: { id: 'table-1', trashed: true, style: TABLE_STYLE.KANBAN },
      }),
    )

    expect(result.value).toEqual({ code: 'AI_ACCESS_TABLE_TRASHED' })
  })

  it('refuses a table that is not a Kanban', () => {
    const result = AiAccess.issue(
      input({
        table: { id: 'table-1', trashed: false, style: TABLE_STYLE.LIST },
      }),
    )

    expect(result.value).toEqual({ code: 'AI_ACCESS_TABLE_NOT_KANBAN' })
  })

  it('checks the trash before the style', () => {
    const result = AiAccess.issue(
      input({
        table: { id: 'table-1', trashed: true, style: TABLE_STYLE.LIST },
      }),
    )

    expect(result.value).toEqual({ code: 'AI_ACCESS_TABLE_TRASHED' })
  })
})

describe('AiAccess.revoke', () => {
  it('stamps the instant and returns it', () => {
    const access = issued()

    const result = access.revoke(NOW)

    expect(result.value).toEqual({ id: 'access-1', revokedAt: NOW })
    expect(access.snapshot().revokedAt).toEqual(NOW)
  })

  it('refuses a credential already revoked and keeps the first instant', () => {
    const access = issued()
    access.revoke(NOW)

    const result = access.revoke(new Date('2026-10-17T12:00:00Z'))

    expect(result.value).toEqual({ code: 'AI_ACCESS_ALREADY_REVOKED' })
    expect(access.snapshot().revokedAt).toEqual(NOW)
  })
})

describe('AiAccess.usableAt', () => {
  it('accepts a live credential before it expires', () => {
    expect(issued().usableAt(NOW).isRight()).toBe(true)
  })

  it('refuses a revoked credential', () => {
    const access = issued()
    access.revoke(NOW)

    expect(access.usableAt(NOW).value).toEqual({ code: 'AI_ACCESS_REVOKED' })
  })

  it('refuses at the expiry instant itself', () => {
    expect(issued().usableAt(EXPIRES).value).toEqual({
      code: 'AI_ACCESS_EXPIRED',
    })
  })

  it('refuses after the expiry', () => {
    expect(issued().usableAt(new Date('2027-02-01T00:00:00Z')).value).toEqual({
      code: 'AI_ACCESS_EXPIRED',
    })
  })
})

describe('AiAccess.restore', () => {
  it('rehydrates the stored state as it is', () => {
    const state = issued().snapshot()

    expect(AiAccess.restore({ ...state, usageCount: 3 }).snapshot()).toEqual({
      ...state,
      usageCount: 3,
    })
  })
})
