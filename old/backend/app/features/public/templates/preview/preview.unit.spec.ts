import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TemplateContract } from '#services/template/template.contract'
import { provide } from '#tests/di-fixtures'
import { templatesWithAcme } from '#tests/template-fixtures'

import PublicTemplatePreviewUseCase from './preview.use-case'

function useCase(): PublicTemplatePreviewUseCase {
  return configureServiceTest({
    service: PublicTemplatePreviewUseCase,
    mocks: [provide(TemplateContract, templatesWithAcme())],
  })
}

describe('templates > preview', () => {
  it('answers the preview image of the template', async () => {
    const result = await useCase().execute({ id: 'acme', locale: 'pt-BR' })

    expect(result.value).toMatchObject({ mime: 'image/webp' })
  })

  it('answers 404 TEMPLATE_NOT_FOUND for an unknown template', async () => {
    const result = await useCase().execute({ id: 'nope', locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TEMPLATE_NOT_FOUND',
    })
  })
})
