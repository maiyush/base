import swagger from '@fastify/swagger'
import Fastify from 'fastify'
import { bootstrap } from 'fastify-decorators'
import { configureServiceTest } from 'fastify-decorators/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import DocumentationOpenapiShowUseCase from './show.use-case'

/**
 * A Fastify of its own, with `@fastify/swagger` and the `bootstrap` that hands
 * the instance to the container, as the kernel does: no database, no HTTP.
 */
const app = Fastify()

beforeAll(async () => {
  await app.register(swagger, {
    openapi: { info: { title: 'LowCodeJS', version: '1.0.0' } },
  })
  app.get(
    '/ping',
    { schema: { response: { 200: { type: 'string' } } } },
    async () => 'pong',
  )
  await app.register(bootstrap, { controllers: [] })
  await app.ready()
})

afterAll(() => app.close())

describe('documentation > openapi > show', () => {
  it('answers the document swagger built from the route schemas', async () => {
    const useCase = configureServiceTest({
      service: DocumentationOpenapiShowUseCase,
    })

    const result = await useCase.execute()

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      info: { title: 'LowCodeJS' },
      paths: { '/ping': { get: expect.anything() } },
    })
  })
})
