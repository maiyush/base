import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { BPM, flowXml, resetBpm } from '#tests/bpm-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * Creating a process in the API suite (TOOL-04): the actor becomes the owner
 * and nothing is mapped yet; an empty title, a missing XML and XML that is not
 * BPMN are refused with 422 and store nothing.
 */
describe('E2E BPM Modeler Create', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function create(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server).post(BPM).set('Cookie', cookies).send(body)
  }

  it('stores the process owned by the actor, without mapped elements', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const xml = flowXml('Solicitar')

    const response = await create(cookies, { title: 'Compras', xml })

    expect(response.statusCode).toBe(201)
    expect(response.body).toMatchObject({
      title: 'Compras',
      xml,
      elements: [],
      trashed: false,
    })
    expect(response.body.owner._id).toBe(user._id.toString())
    expect(
      await stores.bpmProcess
        .collection()
        .countDocuments({ _id: response.body._id }),
    ).toBe(1)
  })

  it('rejects an empty title with 422 pointing at the field', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await create(cookies, {
      title: '',
      xml: flowXml('Tarefa'),
    })

    expect(response.statusCode).toBe(422)
    expect(response.body.errors.title).toBeDefined()
  })

  it('rejects a body without XML with 422', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await create(cookies, { title: 't' })

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })

  it('refuses XML that is not BPMN on save, like analyze does', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await create(cookies, {
      title: 'Quebrado',
      xml: '<nao-e-bpmn',
    })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('BPM_XML_INVALID')
    expect(await stores.bpmProcess.collection().countDocuments({})).toBe(0)
  })
})
