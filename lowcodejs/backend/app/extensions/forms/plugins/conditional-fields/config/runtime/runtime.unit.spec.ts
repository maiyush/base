import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { ConditionalFieldsConfigMemoryRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.memory.repository'
import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import { provide } from '#tests/di-fixtures'
import { stubFieldVisibility } from '#tests/unit-fixtures'

import ConditionalFieldsConfigRuntimeUseCase from './runtime.use-case'

/** `configs` is the repository, or a double with only what the case reads. */
function setup(
  configs: object,
  hidden: string[] = [],
): ConditionalFieldsConfigRuntimeUseCase {
  return configureServiceTest({
    service: ConditionalFieldsConfigRuntimeUseCase,
    mocks: [
      provide(ConditionalFieldsConfigRepository, configs),
      provide(FieldVisibilityService, stubFieldVisibility(hidden)),
    ],
  })
}

describe('conditional-fields > config > runtime', () => {
  it('leaves out the rule from a hidden field and the hidden targets', async () => {
    const origem = FieldFactory.makeTextShortField({
      _id: 'origem',
      slug: 'origem',
    })
    const secreto = FieldFactory.makeTextShortField({
      _id: 'secreto',
      slug: 'secreto',
    })
    const alvo = FieldFactory.makeTextShortField({ _id: 'alvo', slug: 'alvo' })
    const table = TableFactory.makeTable({
      slug: 'clientes',
      fields: [origem, secreto, alvo],
    })
    const configs = new ConditionalFieldsConfigMemoryRepository()
    await configs.save({
      tableId: String(table._id),
      tableSlug: 'clientes',
      rules: [
        {
          id: 'visivel',
          sourceFieldId: 'origem',
          sourceFieldSlug: 'origem',
          sourceValue: 'a',
          showFieldIds: ['alvo', 'secreto'],
          hideFieldIds: [],
        },
        {
          id: 'escondida',
          sourceFieldId: 'secreto',
          sourceFieldSlug: 'secreto',
          sourceValue: 'a',
          showFieldIds: ['alvo'],
          hideFieldIds: [],
        },
      ],
    })

    const result = await setup(configs, ['secreto']).execute({
      table,
      actor: null,
      locale: 'pt-BR',
    })

    expect(result.value).toEqual({
      tableId: String(table._id),
      tableSlug: 'clientes',
      rules: [
        {
          id: 'visivel',
          sourceFieldId: 'origem',
          sourceFieldSlug: 'origem',
          sourceValue: 'a',
          showFieldIds: ['alvo'],
          hideFieldIds: [],
        },
      ],
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = {
      findByTable: (): Promise<never> =>
        Promise.reject(new Error('mongo down')),
    } satisfies Pick<ConditionalFieldsConfigRepository, 'findByTable'>

    const result = await setup(failing).execute({
      table: TableFactory.makeTable(),
      actor: null,
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CONDITIONAL_FIELDS_RUNTIME_ERROR',
    })
  })
})
