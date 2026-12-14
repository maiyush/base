import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TemplateContract } from '#services/template/template.contract'
import { provide } from '#tests/di-fixtures'
import { templatesWithAcme } from '#tests/template-fixtures'

import PublicTemplateStylesheetUseCase from './stylesheet.use-case'

function useCase(): PublicTemplateStylesheetUseCase {
  return configureServiceTest({
    service: PublicTemplateStylesheetUseCase,
    mocks: [provide(TemplateContract, templatesWithAcme())],
  })
}

describe('templates > stylesheet', () => {
  it('answers the validated css of the template', async () => {
    const result = await useCase().execute({ id: 'acme', locale: 'pt-BR' })

    expect(result.value).toContain('--primary')
  })

  it('answers 404 TEMPLATE_NOT_FOUND for an unknown template', async () => {
    const result = await useCase().execute({ id: 'nope', locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TEMPLATE_NOT_FOUND',
    })
  })
})
