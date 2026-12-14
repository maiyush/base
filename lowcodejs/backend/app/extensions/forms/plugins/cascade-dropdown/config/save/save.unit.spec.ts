import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import { CascadeDropdownConfigMemoryRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.memory.repository'
import { CascadeDropdownConfigRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

import CascadeDropdownConfigSaveUseCase from './save.use-case'

/** `tables` is the repository, or a double with only what the case reads. */
function setup(
  configs: CascadeDropdownConfigMemoryRepository,
  tables: object,
): CascadeDropdownConfigSaveUseCase {
  return configureServiceTest({
    service: CascadeDropdownConfigSaveUseCase,
    mocks: [
      provide(CascadeDropdownConfigRepository, configs),
      provide(CascadeDropdownQueryService, {}),
      provide(TableRepository, tables),
    ],
  })
}

const PAYLOAD = {
  targetTableSlug: 'pedidos',
  targetFieldId: 'f',
  actor: actorOf('u'),
  body: {
    sourceTableId: 'ta',
    sourceTableSlug: 'cidades',
    parentFieldId: 'p',
    parentFieldSlug: 'p',
    childFieldId: 'c',
    childFieldSlug: 'c',
    enabled: true,
    parentWidth: 50,
    childWidth: 50,
    filters: [],
  },
}

describe('cascade-dropdown > config > save', () => {
  it('answers 404 and writes nothing when the target table is gone', async () => {
    const configs = new CascadeDropdownConfigMemoryRepository()

    const result = await setup(configs, new TableMemoryRepository()).execute(
      PAYLOAD,
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
    })
    expect(await configs.findByTarget('pedidos', 'f')).toBeNull()
  })

  // Without the `try/catch` an unexpected failure left as an exception, and
  // the global handler answered its own code (`backend.md` §4.2).
  it('answers its own 500 on an unexpected failure', async () => {
    const failing = {
      activeDetailBySlug: (): Promise<never> =>
        Promise.reject(new Error('mongo down')),
    } satisfies Pick<TableRepository, 'activeDetailBySlug'>

    const result = await setup(
      new CascadeDropdownConfigMemoryRepository(),
      failing,
    ).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CASCADE_DROPDOWN_SAVE_CONFIG_ERROR',
    })
  })
})
