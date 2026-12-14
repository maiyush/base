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
import { orFail, stores } from '#tests/stores-fixtures'

/**
 * Updating a process in the API suite (TOOL-04): title and XML are replaced and
 * the mapped elements stay; a body outside the schema and XML that is not BPMN
 * are 422 without touching the store; a missing process and the process of
 * another account answer the same 404 and the latter stays as it was.
 */
describe('E2E BPM Modeler Update', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function update(cookies: string[], id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .put(`${BPM}/${id}`)
      .set('Cookie', cookies)
      .send(body)
  }

  async function stored(id: string): Promise<{ title: string; xml: string }> {
    return orFail(stores.bpmProcess.collection().findOne({ _id: id }))
  }

  it('replaces title and XML and keeps the mapped elements', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Compras', flowXml('Solicitar'))
    const applied = await supertest(kernel.server)
      .post(`${BPM}/${id}/apply`)
      .set('Cookie', cookies)
      .send({ rows: [{ bpmnId: 'Task_1' }] })
    expect(applied.statusCode).toBe(200)
    const xml = flowXml('Solicitar compra')

    const response = await update(cookies, id, { title: 'Compras 2', xml })

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({ title: 'Compras 2', xml })
    expect(
      response.body.elements.map((e: { bpmnId: string }) => e.bpmnId),
    ).toEqual(['Task_1'])
    expect(await stored(id)).toMatchObject({ title: 'Compras 2', xml })
  })

  it('a body outside the schema and XML that is not BPMN are 422 without saving', async () => {
    const { cookies } = await createAuthenticatedUser()
    const xml = flowXml('Tarefa')
    const id = await createProcess(cookies, 'Original', xml)

    const invalid = [
      await update(cookies, id, { title: '', xml }),
      await update(cookies, id, { title: 't' }),
    ]
    const notBpmn = await update(cookies, id, {
      title: 'Quebrado',
      xml: '<nao-e-bpmn',
    })

    for (const response of invalid) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
    expect(`${notBpmn.statusCode} ${notBpmn.body.code}`).toBe(
      '422 BPM_XML_INVALID',
    )
    expect(await stored(id)).toMatchObject({ title: 'Original', xml })
  })

  it('a missing id and the process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const xml = flowXml('Tarefa')
    const id = await createProcess(cookies, 'Do Dono', xml)
    const body = { title: 'invadido', xml }

    expectUniformNotFound(
      await update(cookies, MISSING_PROCESS_ID, body),
      await update(other.cookies, id, body),
    )
    expect((await stored(id)).title).toBe('Do Dono')
  })
})
