import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { ConditionalFieldsConfigMemoryRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.memory.repository'
import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import { provide } from '#tests/di-fixtures'

import ConditionalFieldsConfigUpdateUseCase from './update.use-case'

/** `configs` is the repository, or a double with only what the case reads. */
function setup(configs: object): ConditionalFieldsConfigUpdateUseCase {
  return configureServiceTest({
    service: ConditionalFieldsConfigUpdateUseCase,
    mocks: [provide(ConditionalFieldsConfigRepository, configs)],
  })
}

const tipo = FieldFactory.makeDropdownField(
  [{ id: 'pf', label: 'Pessoa física' }],
  {
    _id: 'tipo',
    slug: 'tipo',
  },
)
const cpf = FieldFactory.makeTextShortField({ _id: 'cpf', slug: 'cpf' })
const table = TableFactory.makeTable({ slug: 'clientes', fields: [tipo, cpf] })

function rule(
  showFieldIds: string[],
  hideFieldIds: string[] = [],
): {
  id: string
  sourceFieldId: string
  sourceFieldSlug: string
  sourceValue: string
  showFieldIds: string[]
  hideFieldIds: string[]
} {
  return {
    id: 'r1',
    sourceFieldId: 'tipo',
    sourceFieldSlug: 'tipo',
    sourceValue: 'pf',
    showFieldIds,
    hideFieldIds,
  }
}

describe('conditional-fields > config > update', () => {
  it('saves the rules of the table', async () => {
    const configs = new ConditionalFieldsConfigMemoryRepository()

    const result = await setup(configs).execute({
      locale: 'pt-BR',
      table,
      rules: [rule(['cpf'])],
    })

    expect(result.value).toMatchObject({ rules: [rule(['cpf'])] })
    expect(
      await configs.findByTable(String(table._id), 'clientes'),
    ).toMatchObject({ rules: [rule(['cpf'])] })
  })

  it('refuses a target that is not a field of the table', async () => {
    const result = await setup(
      new ConditionalFieldsConfigMemoryRepository(),
    ).execute({ locale: 'pt-BR', table, rules: [rule(['nada'])] })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CONDITIONAL_FIELD_TARGET_NOT_FOUND',
    })
  })

  it('refuses a rule that shows and hides the same field', async () => {
    const result = await setup(
      new ConditionalFieldsConfigMemoryRepository(),
    ).execute({ locale: 'pt-BR', table, rules: [rule(['cpf'], ['cpf'])] })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CONDITIONAL_FIELD_RULE_CONFLICT',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = {
      save: (): Promise<never> => Promise.reject(new Error('mongo down')),
    } satisfies Pick<ConditionalFieldsConfigRepository, 'save'>

    const result = await setup(failing).execute({
      locale: 'pt-BR',
      table: TableFactory.makeTable(),
      rules: [],
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CONDITIONAL_FIELDS_UPDATE_CONFIG_ERROR',
    })
  })
})
