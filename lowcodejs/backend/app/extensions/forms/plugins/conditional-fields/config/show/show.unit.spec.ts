import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { ConditionalFieldsConfigMemoryRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.memory.repository'
import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import { provide } from '#tests/di-fixtures'

import ConditionalFieldsConfigShowUseCase from './show.use-case'

/** `configs` is the repository, or a double with only what the case reads. */
function setup(configs: object): ConditionalFieldsConfigShowUseCase {
  return configureServiceTest({
    service: ConditionalFieldsConfigShowUseCase,
    mocks: [provide(ConditionalFieldsConfigRepository, configs)],
  })
}

const RULE = {
  id: 'r1',
  sourceFieldId: 'origem',
  sourceFieldSlug: 'tipo',
  sourceValue: 'a',
  showFieldIds: ['alvo'],
  hideFieldIds: [],
}

describe('conditional-fields > config > show', () => {
  it('answers the stored rules of the table', async () => {
    const configs = new ConditionalFieldsConfigMemoryRepository()
    const table = TableFactory.makeTable({ slug: 'clientes' })
    await configs.save({
      tableId: String(table._id),
      tableSlug: 'clientes',
      rules: [RULE],
    })

    const result = await setup(configs).execute({ ...table, locale: 'pt-BR' })

    expect(result.value).toMatchObject({ tableSlug: 'clientes', rules: [RULE] })
  })

  it('answers an empty config before the table has one', async () => {
    const table = TableFactory.makeTable({ slug: 'clientes' })

    const result = await setup(
      new ConditionalFieldsConfigMemoryRepository(),
    ).execute({ ...table, locale: 'pt-BR' })

    expect(result.value).toEqual({
      tableId: String(table._id),
      tableSlug: 'clientes',
      rules: [],
    })
  })

  // Without the `try/catch` an unexpected failure left as an exception, and
  // the global handler answered its own code (`backend.md` §4.2).
  it('answers its own 500 on an unexpected failure', async () => {
    const failing = {
      findByTable: (): Promise<never> =>
        Promise.reject(new Error('mongo down')),
    } satisfies Pick<ConditionalFieldsConfigRepository, 'findByTable'>

    const result = await setup(failing).execute({
      ...TableFactory.makeTable(),
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CONDITIONAL_FIELDS_GET_CONFIG_ERROR',
    })
  })
})
