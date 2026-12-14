import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TemplateContract } from '#services/template/template.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { templatesWithAcme } from '#tests/template-fixtures'

import AdministratorTemplateListUseCase from './list.use-case'

describe('templates > list', () => {
  it('answers the catalog with the preview address and the accepted fonts', async () => {
    const useCase = configureServiceTest({
      service: AdministratorTemplateListUseCase,
      mocks: [provide(TemplateContract, templatesWithAcme())],
    })

    const result = await useCase.execute({ actor: actorOf('user-1') })

    expect(result.value).toMatchObject([
      {
        id: 'acme',
        name: 'Acme',
        previewUrl: '/templates/acme/preview',
        customizable: ['primary'],
        fonts: expect.arrayContaining(['Georgia', 'Arial']),
      },
    ])
  })
})
