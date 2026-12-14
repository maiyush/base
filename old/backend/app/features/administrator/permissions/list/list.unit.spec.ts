import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedPermissions } from '#tests/user-group-fixtures'

import AdministratorPermissionListUseCase from './list.use-case'

describe('permissions > list', () => {
  it('lists the live catalog by name', async () => {
    const catalog = new PermissionMemoryRepository()
    await seedPermissions(catalog, ['VIEW_TABLE', 'CREATE_ROW'])
    const useCase = new AdministratorPermissionListUseCase(
      catalog,
      new I18nService(),
    )

    const result = await useCase.execute({ locale: 'pt-BR' })
    if (result.isLeft()) throw new Error(result.value.code)

    expect(result.value.map((permission) => permission.slug)).toEqual([
      'CREATE_ROW',
      'VIEW_TABLE',
    ])
  })
})
