import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import {
  BPM,
  createBrokenProcess,
  createOtherModeler,
  createProcess,
  expectUniformNotFound,
  flowXml,
  MISSING_PROCESS_ID,
  resetBpm,
} from '#tests/bpm-fixtures'

/**
 * Analyzing the diagram in the API suite (TOOL-04): one row per mappable
 * element with its state and upstream user task; XML that is not BPMN is 422;
 * a missing process and the process of another account answer the same 404.
 */
describe('E2E BPM Modeler Analyze', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function analyze(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server)
      .post(`${BPM}/${id}/analyze`)
      .set('Cookie', cookies)
  }

  it('returns one new row per element, pointing to the upstream user task', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Compras', flowXml('Solicitar'))

    const response = await analyze(cookies, id)

    type Row = { bpmnId: string; state: string; sourceBpmnId: string | null }
    const rows: Array<Row> = response.body.rows
    const byId = (bpmnId: string): Row | undefined =>
      rows.find((row) => row.bpmnId === bpmnId)
    expect(response.statusCode).toBe(200)
    expect(rows.map((row) => row.bpmnId).sort()).toEqual([
      'Gw_1',
      'Svc_1',
      'Task_1',
    ])
    expect(rows.every((row) => row.state === 'new')).toBe(true)
    expect(byId('Gw_1')?.sourceBpmnId).toBe('Task_1')
    expect(byId('Svc_1')?.sourceBpmnId).toBe('Task_1')
  })

  it('returns 422 for XML that is not BPMN', async () => {
    const { cookies } = await createAuthenticatedUser()
    // Save already refuses invalid XML; the old process, stored before that
    // check, is what reaches analyze broken.
    const broken = await createBrokenProcess(
      cookies,
      'Quebrado',
      '<definitions><oops',
    )

    const response = await analyze(cookies, broken)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('BPM_XML_INVALID')
  })

  it('a missing id and the process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const id = await createProcess(cookies, 'Do Dono', flowXml('Tarefa'))

    expectUniformNotFound(
      await analyze(cookies, MISSING_PROCESS_ID),
      await analyze(other.cookies, id),
    )
  })
})
