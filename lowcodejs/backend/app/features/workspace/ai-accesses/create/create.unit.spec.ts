import { createHash } from 'node:crypto'

import { TABLE_STYLE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { Origins } from '#core/origin'
import { TableFactory } from '#database/factories/table.factory'
import { AiAccessMemoryRepository } from '#repositories/ai-access/ai-access.memory.repository'
import { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import { UserRepository } from '#repositories/user/user.repository'
import AiAccessService from '#services/ai-access/ai-access.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import {
  AI_ACCESS_BOARD,
  AI_ACCESS_NOW,
  AI_ACCESS_OWNER,
} from '#tests/ai-access-fixtures'
import { provide } from '#tests/di-fixtures'

import WorkspaceAiAccessCreateUseCase from './create.use-case'

function setup(): {
  accesses: AiAccessMemoryRepository
  useCase: WorkspaceAiAccessCreateUseCase
} {
  const accesses = new AiAccessMemoryRepository()
  const date = new DateFake(AI_ACCESS_NOW)
  // The real service: the secret is minted, not stood in.
  const service = configureServiceTest({
    service: AiAccessService,
    mocks: [
      provide(UserRepository, { findActiveView: async () => null }),
      provide(AiAccessRepository, accesses),
      provide(DateContract, date),
    ],
  })
  return {
    accesses,
    useCase: new WorkspaceAiAccessCreateUseCase(
      accesses,
      service,
      date,
      new I18nService(),
    ),
  }
}

const KANBAN = TableFactory.makeTable({
  _id: AI_ACCESS_BOARD,
  slug: 'quadro',
  style: TABLE_STYLE.KANBAN,
})

describe('ai-accesses > create', () => {
  it('issues a credential on the board and returns the secret once', async () => {
    const { accesses, useCase } = setup()

    const result = await useCase.execute({
      actor: actorOf(AI_ACCESS_OWNER),
      table: KANBAN,
      workspace: null,
      label: 'Claude no board',
      expiresInDays: 30,
    })

    if (result.isLeft()) throw new Error(result.value.code)
    const created = result.value
    expect(created).toMatchObject({
      label: 'Claude no board',
      mcpUrl: Origins.mcpServerUrl(),
      workspace: null,
      name: 'quadro',
      expiresAt: new Date('2026-11-15T12:00:00.000Z'),
    })
    expect(created.secret.startsWith(created.tokenPrefix)).toBe(true)

    const stored = await accesses.findActiveByTokenHash(
      createHash('sha256').update(created.secret).digest('hex'),
    )
    expect(stored?.snapshot()).toMatchObject({
      id: created._id,
      user: AI_ACCESS_OWNER,
      createdBy: AI_ACCESS_OWNER,
      table: AI_ACCESS_BOARD,
      tokenPrefix: created.tokenPrefix,
      revokedAt: null,
    })
  })

  it('answers with the workspace slug on a workspace plane', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      actor: actorOf(AI_ACCESS_OWNER),
      table: KANBAN,
      workspace: {
        _id: 'workspace-1',
        slug: 'acme',
        name: 'Acme',
        description: null,
        logo: null,
        dataDatabase: 'acme',
        storagePrefix: 'acme',
        isDefault: false,
        owner: AI_ACCESS_OWNER,
        createdAt: AI_ACCESS_NOW,
        updatedAt: null,
        trashedAt: null,
        trashed: false,
      },
      label: 'Claude no board',
      expiresInDays: 30,
    })

    expect(result.value).toMatchObject({ workspace: 'acme' })
  })

  it('answers 404 for a trashed board and stores nothing', async () => {
    const { accesses, useCase } = setup()

    const result = await useCase.execute({
      actor: actorOf(AI_ACCESS_OWNER),
      table: TableFactory.makeTable({
        _id: AI_ACCESS_BOARD,
        style: TABLE_STYLE.KANBAN,
        trashed: true,
      }),
      workspace: null,
      label: 'Claude no board',
      expiresInDays: 30,
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
    })
    expect(
      await accesses.listOwnedByTable(AI_ACCESS_BOARD, AI_ACCESS_OWNER),
    ).toEqual([])
  })

  it('answers 422 for a table that is not a Kanban and stores nothing', async () => {
    const { accesses, useCase } = setup()

    const result = await useCase.execute({
      actor: actorOf(AI_ACCESS_OWNER),
      table: TableFactory.makeTable({
        _id: AI_ACCESS_BOARD,
        style: TABLE_STYLE.LIST,
      }),
      workspace: null,
      label: 'Claude no board',
      expiresInDays: 30,
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'AI_ACCESS_TABLE_NOT_KANBAN',
    })
    expect(
      await accesses.listOwnedByTable(AI_ACCESS_BOARD, AI_ACCESS_OWNER),
    ).toEqual([])
  })
})
