import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableRepository } from '#repositories/table/table.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowSecrecyService from '#services/row-secrecy/row-secrecy.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import CascadeDropdownChildOptionsListUseCase from './list.use-case'

/**
 * The use-case had no `try/catch`: an unexpected failure left it as an
 * exception, and the global handler answered with its own code instead of
 * the use-case's 500 (`backend.md` §4.2).
 */
async function failing(): Promise<never> {
  throw new Error('mongo down')
}

describe('cascade-dropdown > child-options > list', () => {
  it('answers its own 500 on an unexpected failure', async () => {
    const useCase = configureServiceTest({
      service: CascadeDropdownChildOptionsListUseCase,
      mocks: [
        provide(CascadeDropdownQueryService, {
          findUsableConfig: failing,
        }),
        provide(RowAccessGuardService, {}),
        provide(FieldVisibilityService, {}),
        provide(TableRepository, {}),
        provide(RowRepository, new RowMemoryRepository()),
        provide(RowSecrecyService, {}),
      ],
    })

    const result = await useCase.execute({
      sourceTableSlug: 'a',
      targetTableSlug: 'b',
      targetFieldId: 'f',
      page: 1,
      perPage: 10,
      actor: actorOf('u'),
    })

    expect(result.isLeft()).toBe(true)
    expect(result.value).toMatchObject({
      status: 500,
      code: 'CASCADE_DROPDOWN_CHILD_OPTIONS_ERROR',
    })
  })
})
