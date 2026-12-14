import { TABLE_STYLE } from '@lowcodejs/shared'

import type { AiAccessIssueInput } from '#domain/ai-access/ai-access.entity'
import { AiAccess } from '#domain/ai-access/ai-access.entity'
import type { AiAccessMemoryRepository } from '#repositories/ai-access/ai-access.memory.repository'

/** The instant every ai-access unit spec runs at. */
export const AI_ACCESS_NOW = new Date('2026-10-16T12:00:00.000Z')

export const AI_ACCESS_OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa'
export const AI_ACCESS_BOARD = 'bbbbbbbbbbbbbbbbbbbbbbbb'

/** A live credential of `AI_ACCESS_OWNER` on `AI_ACCESS_BOARD`, with the given overrides. */
export async function seedAiAccess(
  accesses: AiAccessMemoryRepository,
  overrides: Partial<AiAccessIssueInput> = {},
): Promise<AiAccess> {
  const issued = AiAccess.issue({
    id: accesses.nextId(),
    user: AI_ACCESS_OWNER,
    table: {
      id: AI_ACCESS_BOARD,
      trashed: false,
      style: TABLE_STYLE.KANBAN,
    },
    label: 'Claude no board',
    tokenHash: accesses.nextId().padStart(64, '0'),
    tokenPrefix: 'lcj_abcdef',
    expiresAt: new Date('2027-01-14T12:00:00.000Z'),
    createdBy: AI_ACCESS_OWNER,
    ...overrides,
  })
  if (issued.isLeft()) throw new Error(issued.value.code)
  await accesses.create(issued.value)
  return issued.value
}
