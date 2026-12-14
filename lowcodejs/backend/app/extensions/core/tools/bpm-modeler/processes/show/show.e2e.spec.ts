import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  BPM,
  createOtherModeler,
  createProcess,
  expectUniformNotFound,
  flowXml,
  MISSING_PROCESS_ID,
  resetBpm,
} from '#tests/bpm-fixtures'

/**
 * Showing a process in the API suite (TOOL-04): the owner reads title and XML;
 * a missing process and the process of another account answer the same 404.
 */
describe('E2E BPM Modeler Show', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function show(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server).get(`${BPM}/${id}`).set('Cookie', cookies)
  }

  it('returns the title, the XML and the mapped elements', async () => {
    const { cookies } = await createAuthenticatedUser()
    const xml = flowXml('Solicitar')
    const id = await createProcess(cookies, 'Compras', xml)

    const response = await show(cookies, id)

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({
      _id: id,
      title: 'Compras',
      xml,
      elements: [],
    })
  })

  it('a missing id and the process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const id = await createProcess(cookies, 'Do Dono', flowXml('Tarefa'))

    expectUniformNotFound(
      await show(cookies, MISSING_PROCESS_ID),
      await show(other.cookies, id),
    )
  })
})
