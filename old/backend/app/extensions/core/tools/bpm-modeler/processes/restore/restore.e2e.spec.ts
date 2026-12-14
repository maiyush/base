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
 * Restoring from the trash in the API suite (TOOL-04): the process goes back
 * to the list; a missing process and the trashed process of another account
 * answer the same 404 and the latter stays in the trash.
 */
describe('E2E BPM Modeler Restore', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function restore(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server)
      .patch(`${BPM}/${id}/restore`)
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

  it('takes the process out of the trash and back to the list', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await trashedProcess(cookies)

    const response = await restore(cookies, id)
    const listed = await supertest(kernel.server)
      .get(BPM)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({ _id: id, trashed: false })
    expect(listed.body.data.map((row: { _id: string }) => row._id)).toEqual([
      id,
    ])
  })

  it('a missing id and the trashed process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const id = await trashedProcess(cookies)

    expectUniformNotFound(
      await restore(cookies, MISSING_PROCESS_ID),
      await restore(other.cookies, id),
    )
    const after = await orFail(
      stores.bpmProcess.collection().findOne({ _id: id }),
    )
    expect(after.trashed).toBe(true)
  })
})
