import { right } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { UserFactory } from '#database/factories/user.factory'
import { UserRepository } from '#repositories/user/user.repository'
import RowDetailService from '#services/row-detail/row-detail.service'
import RowReaderAudienceService from '#services/row-reader-audience/row-reader-audience.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import WorkspaceRowMentionCandidatesUseCase from './mention-candidates.use-case'

const ROW = makeRow({ _id: 'card-1' })
const TABLE = TableFactory.makeTable({ slug: 'quadro' })

const MEMBERS: User[] = [
  UserFactory.makeUser({ _id: 'ana', name: 'Ana' }),
  UserFactory.makeUser({ _id: 'bruno', name: 'Bruno' }),
  UserFactory.makeUser({ _id: 'carla', name: 'Carla' }),
]

function build(readers: string[]): WorkspaceRowMentionCandidatesUseCase {
  return configureServiceTest({
    service: WorkspaceRowMentionCandidatesUseCase,
    mocks: [
      provide(RowDetailService, {
        show: async () => right({ row: ROW, table: TABLE }),
      }),
      provide(WorkspaceService, {
        currentPlaneMemberIds: async (): Promise<string[]> =>
          MEMBERS.map((user) => String(user._id)),
      }),
      provide(UserRepository, {
        pageLookup: async (): Promise<User[]> => MEMBERS,
        listEnabledViews: async (ids: string[]): Promise<User[]> =>
          MEMBERS.filter((user) => ids.includes(String(user._id))),
      }),
      provide(RowReaderAudienceService, {
        canRead: async (user: User): Promise<boolean> =>
          readers.includes(String(user._id)),
      }),
    ],
  })
}

const PAYLOAD = {
  slug: 'quadro',
  _id: 'card-1',
  page: 1,
  perPage: 10,
  actor: actorOf('ana'),
  locale: 'pt-BR' as const,
}

describe('rows > mention-candidates', () => {
  it('offers only who reads the table and the card, with _id and name', async () => {
    const result = await build(['ana', 'carla']).execute(PAYLOAD)

    expect(result.value).toEqual({
      data: [
        { _id: 'ana', name: 'Ana' },
        { _id: 'carla', name: 'Carla' },
      ],
      meta: expect.objectContaining({ total: 2 }),
    })
  })

  it('paginates after filtering', async () => {
    const result = await build(['ana', 'bruno', 'carla']).execute({
      ...PAYLOAD,
      page: 2,
      perPage: 2,
    })

    expect(result.value).toEqual({
      data: [{ _id: 'carla', name: 'Carla' }],
      meta: expect.objectContaining({ total: 3 }),
    })
  })
})
