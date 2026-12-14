import { describe, expect, it } from 'vitest'

import { AiAccessMemoryRepository } from '#repositories/ai-access/ai-access.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import {
  AI_ACCESS_BOARD,
  AI_ACCESS_NOW,
  AI_ACCESS_OWNER,
  seedAiAccess,
} from '#tests/ai-access-fixtures'

import WorkspaceAiAccessRevokeUseCase from './revoke.use-case'

function setup(): {
  accesses: AiAccessMemoryRepository
  useCase: WorkspaceAiAccessRevokeUseCase
} {
  const accesses = new AiAccessMemoryRepository()
  return {
    accesses,
    useCase: new WorkspaceAiAccessRevokeUseCase(
      accesses,
      new DateFake(AI_ACCESS_NOW),
      new I18nService(),
    ),
  }
}

describe('ai-accesses > revoke', () => {
  it('revokes the credential at the current instant', async () => {
    const { accesses, useCase } = setup()
    const access = await seedAiAccess(accesses)

    const result = await useCase.execute({
      _id: access.id,
      table: AI_ACCESS_BOARD,
      actor: actorOf(AI_ACCESS_OWNER),
    })

    expect(result.value).toEqual({ _id: access.id, revokedAt: AI_ACCESS_NOW })
    const stored = await accesses.findActiveByTokenHash(
      access.snapshot().tokenHash,
    )
    expect(stored?.snapshot().revokedAt).toEqual(AI_ACCESS_NOW)
  })

  it('answers 404 to a second revocation and keeps the first instant', async () => {
    const { accesses, useCase } = setup()
    const access = await seedAiAccess(accesses)
    const payload = {
      _id: access.id,
      table: AI_ACCESS_BOARD,
      actor: actorOf(AI_ACCESS_OWNER),
    }
    await useCase.execute(payload)

    const again = await new WorkspaceAiAccessRevokeUseCase(
      accesses,
      new DateFake(new Date('2026-10-17T12:00:00.000Z')),
      new I18nService(),
    ).execute(payload)

    expect(again.value).toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    })
    const stored = await accesses.findActiveByTokenHash(
      access.snapshot().tokenHash,
    )
    expect(stored?.snapshot().revokedAt).toEqual(AI_ACCESS_NOW)
  })

  it.each([
    ['of another person', { actor: actorOf('cccccccccccccccccccccccc') }],
    ['on another board', { table: 'dddddddddddddddddddddddd' }],
    ['that does not exist', { _id: 'eeeeeeeeeeeeeeeeeeeeeeee' }],
  ])(
    'answers 404 for a credential %s and revokes nothing',
    async (_name, change) => {
      const { accesses, useCase } = setup()
      const access = await seedAiAccess(accesses)

      const result = await useCase.execute({
        _id: access.id,
        table: AI_ACCESS_BOARD,
        actor: actorOf(AI_ACCESS_OWNER),
        ...change,
      })

      expect(result.value).toMatchObject({
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
      })
      const stored = await accesses.findActiveByTokenHash(
        access.snapshot().tokenHash,
      )
      expect(stored?.snapshot().revokedAt).toBeNull()
    },
  )
})
