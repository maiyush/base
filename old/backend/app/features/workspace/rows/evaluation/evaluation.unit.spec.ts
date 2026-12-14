import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import WorkspaceRowEvaluationUseCase from '#features/workspace/rows/evaluation/evaluation.use-case'
import { EvaluationMemoryRepository } from '#repositories/evaluation/evaluation.memory.repository'
import { EvaluationRepository } from '#repositories/evaluation/evaluation.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  HIDDEN_SLUG,
  hiddenFieldMocks,
  StubFieldVisibility,
  StubVoteRow,
} from '#tests/hidden-field-projection-fixtures'

const FIELD = 'notas'

function setup(): {
  readonly evaluations: EvaluationMemoryRepository
  readonly row: StubVoteRow
  readonly rate: (value: number, actorId?: string) => Promise<void>
} {
  const evaluations = new EvaluationMemoryRepository()
  const row = new StubVoteRow()
  const useCase = configureServiceTest({
    service: WorkspaceRowEvaluationUseCase,
    mocks: [
      ...hiddenFieldMocks(new StubFieldVisibility(), row),
      provide(EvaluationRepository, evaluations),
    ],
  })
  return {
    evaluations,
    row,
    rate: async (value, actorId = 'user-1'): Promise<void> => {
      const result = await useCase.execute({
        slug: 'tabela',
        _id: 'row-1',
        field: FIELD,
        value,
        actor: actorOf(actorId),
      })
      if (result.isLeft()) throw new Error(result.value.code)
    },
  }
}

describe('rows > evaluation', () => {
  /**
   * `POST /rows/:_id/reaction` and `/evaluation` ended in `transform` +
   * `maskPasswords` and returned the **whole** row: one rating was enough to
   * read what `GET /rows/:_id` hides. Both routes project in the
   * `detail` context, the same as `show`.
   */
  it('does not answer the hidden field and asks for the detail context', async () => {
    const visibility = new StubFieldVisibility()
    const useCase = configureServiceTest({
      service: WorkspaceRowEvaluationUseCase,
      mocks: [
        ...hiddenFieldMocks(visibility),
        provide(EvaluationRepository, new EvaluationMemoryRepository()),
      ],
    })

    const result = await useCase.execute({
      slug: 'tabela',
      _id: 'row-1',
      field: FIELD,
      value: 5,
      actor: actorOf('user-1'),
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).not.toHaveProperty(HIDDEN_SLUG)
    expect(visibility.contexts).toEqual(['detail'])
  })

  it('answers 404 ROW_NOT_FOUND, as a missing row, to whoever cannot read the row', async () => {
    const row = new StubVoteRow()
    const useCase = configureServiceTest({
      service: WorkspaceRowEvaluationUseCase,
      mocks: [
        ...hiddenFieldMocks(new StubFieldVisibility(), row, ['row-1']),
        provide(EvaluationRepository, new EvaluationMemoryRepository()),
      ],
    })

    const result = await useCase.execute({
      slug: 'tabela',
      _id: 'row-1',
      field: FIELD,
      value: 4,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(row.idsIn(FIELD)).toEqual([])
  })

  it('the first rating is stored and linked to the row', async () => {
    const { evaluations, row, rate } = setup()

    await rate(4)

    const [id] = row.idsIn(FIELD)
    expect(row.idsIn(FIELD)).toHaveLength(1)
    expect(
      (
        await evaluations.findActiveByUserAmong(row.idsIn(FIELD), 'user-1')
      )?.snapshot(),
    ).toEqual({ id, user: 'user-1', value: 4 })
  })

  it('the same value again replaces the rating, it does not take it back', async () => {
    const { evaluations, row, rate } = setup()
    await rate(4)
    const [old = ''] = row.idsIn(FIELD)

    await rate(4)

    const [current = ''] = row.idsIn(FIELD)
    expect(row.idsIn(FIELD)).toHaveLength(1)
    expect(current).not.toBe(old)
    expect(await evaluations.findActiveByUserAmong([old], 'user-1')).toBeNull()
    expect(
      (
        await evaluations.findActiveByUserAmong([current], 'user-1')
      )?.snapshot(),
    ).toMatchObject({ value: 4 })
  })

  it('a new rating takes the place of the old one and keeps the others', async () => {
    const { evaluations, row, rate } = setup()
    await rate(2)
    await rate(3, 'user-2')
    const [old = '', other] = row.idsIn(FIELD)

    await rate(5)

    const [swapped = '', kept] = row.idsIn(FIELD)
    expect(kept).toBe(other)
    expect(await evaluations.findActiveByUserAmong([old], 'user-1')).toBeNull()
    expect(
      (
        await evaluations.findActiveByUserAmong([swapped], 'user-1')
      )?.snapshot(),
    ).toMatchObject({ value: 5 })
  })
})
