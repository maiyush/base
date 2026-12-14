import { REACTION_TYPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { ReactionType } from '#domain/reaction/reaction.entity'
import WorkspaceRowReactionUseCase from '#features/workspace/rows/reaction/reaction.use-case'
import { ReactionMemoryRepository } from '#repositories/reaction/reaction.memory.repository'
import { ReactionRepository } from '#repositories/reaction/reaction.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  HIDDEN_SLUG,
  hiddenFieldMocks,
  StubFieldVisibility,
  StubVoteRow,
} from '#tests/hidden-field-projection-fixtures'

const FIELD = 'reacoes'

function setup(): {
  readonly reactions: ReactionMemoryRepository
  readonly row: StubVoteRow
  readonly visibility: StubFieldVisibility
  readonly react: (type: ReactionType, actorId?: string) => Promise<void>
} {
  const reactions = new ReactionMemoryRepository()
  const row = new StubVoteRow()
  const visibility = new StubFieldVisibility()
  const useCase = configureServiceTest({
    service: WorkspaceRowReactionUseCase,
    mocks: [
      ...hiddenFieldMocks(visibility, row),
      provide(ReactionRepository, reactions),
    ],
  })
  return {
    reactions,
    row,
    visibility,
    react: async (type, actorId = 'user-1'): Promise<void> => {
      const result = await useCase.execute({
        slug: 'tabela',
        _id: 'row-1',
        field: FIELD,
        type,
        actor: actorOf(actorId),
      })
      if (result.isLeft()) throw new Error(result.value.code)
    },
  }
}

describe('rows > reaction', () => {
  /**
   * `POST /rows/:_id/reaction` and `/evaluation` ended in `transform` +
   * `maskPasswords` and returned the **whole** row: one reaction was enough to
   * read what `GET /rows/:_id` hides. Both routes project in the
   * `detail` context, the same as `show`.
   */
  it('does not answer the hidden field and asks for the detail context', async () => {
    const visibility = new StubFieldVisibility()
    const useCase = configureServiceTest({
      service: WorkspaceRowReactionUseCase,
      mocks: [
        ...hiddenFieldMocks(visibility),
        provide(ReactionRepository, new ReactionMemoryRepository()),
      ],
    })

    const result = await useCase.execute({
      slug: 'tabela',
      _id: 'row-1',
      field: FIELD,
      type: REACTION_TYPE.LIKE,
      actor: actorOf('user-1'),
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).not.toHaveProperty(HIDDEN_SLUG)
    expect(visibility.contexts).toEqual(['detail'])
  })

  it('answers 404 ROW_NOT_FOUND, as a missing row, to whoever cannot read the row', async () => {
    const row = new StubVoteRow()
    const useCase = configureServiceTest({
      service: WorkspaceRowReactionUseCase,
      mocks: [
        ...hiddenFieldMocks(new StubFieldVisibility(), row, ['row-1']),
        provide(ReactionRepository, new ReactionMemoryRepository()),
      ],
    })

    const result = await useCase.execute({
      slug: 'tabela',
      _id: 'row-1',
      field: FIELD,
      type: REACTION_TYPE.LIKE,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(row.idsIn(FIELD)).toEqual([])
  })

  it('the first reaction is stored and linked to the row', async () => {
    const { reactions, row, react } = setup()

    await react(REACTION_TYPE.LIKE)

    const [id] = row.idsIn(FIELD)
    const stored = await reactions.findActiveByUserAmong(
      row.idsIn(FIELD),
      'user-1',
    )
    expect(row.idsIn(FIELD)).toHaveLength(1)
    expect(stored?.snapshot()).toEqual({
      id,
      user: 'user-1',
      type: REACTION_TYPE.LIKE,
    })
  })

  it('the same type again takes the reaction back', async () => {
    const { reactions, row, react } = setup()
    await react(REACTION_TYPE.LIKE)
    const [id = ''] = row.idsIn(FIELD)

    await react(REACTION_TYPE.LIKE)

    expect(row.idsIn(FIELD)).toEqual([])
    expect(await reactions.findActiveByUserAmong([id], 'user-1')).toBeNull()
  })

  it('another type replaces the reaction in the same position', async () => {
    const { reactions, row, react } = setup()
    await react(REACTION_TYPE.LIKE, 'user-2')
    await react(REACTION_TYPE.LIKE)
    const [other, old = ''] = row.idsIn(FIELD)

    await react(REACTION_TYPE.UNLIKE)

    const [kept, swapped = ''] = row.idsIn(FIELD)
    expect(kept).toBe(other)
    expect(swapped).not.toBe(old)
    expect(await reactions.findActiveByUserAmong([old], 'user-1')).toBeNull()
    expect(
      (await reactions.findActiveByUserAmong([swapped], 'user-1'))?.snapshot(),
    ).toMatchObject({ type: REACTION_TYPE.UNLIKE })
  })
})
