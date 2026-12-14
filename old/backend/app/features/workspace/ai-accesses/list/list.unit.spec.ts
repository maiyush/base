import { TABLE_STYLE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { AiAccessMemoryRepository } from '#repositories/ai-access/ai-access.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import {
  AI_ACCESS_BOARD,
  AI_ACCESS_OWNER,
  seedAiAccess,
} from '#tests/ai-access-fixtures'

import WorkspaceAiAccessListUseCase from './list.use-case'

describe('ai-accesses > list', () => {
  it("lists the caller's credentials on the board, newest first, without the hash", async () => {
    const accesses = new AiAccessMemoryRepository()
    const useCase = new WorkspaceAiAccessListUseCase(
      accesses,
      new I18nService(),
    )
    const older = await seedAiAccess(accesses, { label: 'primeira' })
    const newer = await seedAiAccess(accesses, { label: 'segunda' })

    const result = await useCase.execute({
      table: AI_ACCESS_BOARD,
      actor: actorOf(AI_ACCESS_OWNER),
    })

    expect(result.value).toEqual({
      data: [
        {
          _id: newer.id,
          label: 'segunda',
          tokenPrefix: 'lcj_abcdef',
          expiresAt: newer.snapshot().expiresAt,
          revokedAt: null,
          lastUsedAt: null,
          usageCount: 0,
        },
        {
          _id: older.id,
          label: 'primeira',
          tokenPrefix: 'lcj_abcdef',
          expiresAt: older.snapshot().expiresAt,
          revokedAt: null,
          lastUsedAt: null,
          usageCount: 0,
        },
      ],
    })
  })

  it("leaves out other people's credentials on the same board", async () => {
    const accesses = new AiAccessMemoryRepository()
    const useCase = new WorkspaceAiAccessListUseCase(
      accesses,
      new I18nService(),
    )
    await seedAiAccess(accesses, { user: 'cccccccccccccccccccccccc' })

    const result = await useCase.execute({
      table: AI_ACCESS_BOARD,
      actor: actorOf(AI_ACCESS_OWNER),
    })

    expect(result.value).toEqual({ data: [] })
  })

  it('leaves out the credentials of another board', async () => {
    const accesses = new AiAccessMemoryRepository()
    const useCase = new WorkspaceAiAccessListUseCase(
      accesses,
      new I18nService(),
    )
    await seedAiAccess(accesses, {
      table: {
        id: 'dddddddddddddddddddddddd',
        trashed: false,
        style: TABLE_STYLE.KANBAN,
      },
    })

    const result = await useCase.execute({
      table: AI_ACCESS_BOARD,
      actor: actorOf(AI_ACCESS_OWNER),
    })

    expect(result.value).toEqual({ data: [] })
  })
})
