import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TemplateContract } from '#services/template/template.contract'
import { provide } from '#tests/di-fixtures'
import { templatesWithAcme } from '#tests/template-fixtures'

import PublicTemplateFontUseCase from './font.use-case'

function useCase(): PublicTemplateFontUseCase {
  return configureServiceTest({
    service: PublicTemplateFontUseCase,
    mocks: [provide(TemplateContract, templatesWithAcme())],
  })
}

describe('templates > font', () => {
  it('answers 404 for a font the manifest does not declare', async () => {
    const result = await useCase().execute({
      id: 'acme',
      file: 'inter.woff2',
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TEMPLATE_NOT_FOUND',
    })
  })
})
