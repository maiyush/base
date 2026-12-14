import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import RowService from '#services/row/row.service'
import { provide } from '#tests/di-fixtures'

import FieldValidationService from './field-validation.service'
import FieldValidationRuleRegistryService from '../field-validation-rule-registry/field-validation-rule-registry.service'

/**
 * Each rule says where it applies (`appliesTo`) and narrows its value on that
 * promise. The row pass called `validate` on every configured rule, so a rule
 * left on a field it does not apply to (type changed, or saved before the
 * create checked it) ran on a shape it never narrows (F4b-11).
 */
describe('field validation > appliesTo', () => {
  function setup(applies: boolean, ran: string[]): FieldValidationService {
    const rule = {
      appliesTo: (): boolean => applies,
      validate: async (): Promise<string> => {
        ran.push('validate')
        return 'falhou'
      },
    }
    return configureServiceTest({
      service: FieldValidationService,
      mocks: [
        provide(RowService, {}),
        provide(FieldValidationRuleRegistryService, {
          get: (): object => rule,
        }),
        provide(UserRepository, {}),
        provide(UserGroupRepository, {}),
      ],
    })
  }

  const table = TableFactory.makeTable({
    fields: [
      FieldFactory.makeField({
        slug: 'nota',
        type: FIELD_TYPE.DATE,
        validations: [{ rule: FIELD_VALIDATION.IS_IN_RANGE, config: {} }],
      }),
    ],
  })

  it('skips a rule that does not apply to the field', async () => {
    const ran: string[] = []

    const errors = await setup(false, ran).validate({ nota: 'x' }, table)

    expect(errors).toBeNull()
    expect(ran).toEqual([])
  })

  it('runs a rule that applies', async () => {
    const ran: string[] = []

    const errors = await setup(true, ran).validate({ nota: 'x' }, table)

    expect(errors).toEqual({ nota: 'falhou' })
    expect(ran).toEqual(['validate'])
  })
})
