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
import { stores } from '#tests/stores-fixtures'

/**
 * Permanent deletion in the API suite (TOOL-04): only what is in the trash is
 * deleted; a process outside the trash is 404 and stays; a missing process and
 * the trashed process of another account answer the same 404.
 */
describe('E2E BPM Modeler Remove', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function remove(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server)
      .delete(`${BPM}/${id}`)
      .set('Cookie', cookies)
  }

  async function trashedProcess(cookies: string[]): Promise<string> {
    const id = await createProcess(cookies, 'Lixeira', flowXml('Tarefa'))
    const trashed = await supertest(kernel.server)
      .patch(`${BPM}/${id}/trash`)
      .set('Cookie', cookies)
    expect(trashed.statusCode).toBe(200)
    return id
  }

  function count(id: string): Promise<number> {
    return stores.bpmProcess.collection().countDocuments({ _id: id })
  }

  it('deletes the trashed process for good', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await trashedProcess(cookies)

    const response = await remove(cookies, id)

    expect(response.statusCode).toBe(200)
    expect(response.body._id).toBe(id)
    expect(await count(id)).toBe(0)
  })

  it('a process outside the trash is 404 and stays', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Ativo', flowXml('Tarefa'))

    const response = await remove(cookies, id)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '404 BPM_PROCESS_NOT_FOUND',
    )
    expect(await count(id)).toBe(1)
  })

  it('a missing id and the trashed process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const id = await trashedProcess(cookies)

    expectUniformNotFound(
      await remove(cookies, MISSING_PROCESS_ID),
      await remove(other.cookies, id),
    )
    expect(await count(id)).toBe(1)
  })
})
