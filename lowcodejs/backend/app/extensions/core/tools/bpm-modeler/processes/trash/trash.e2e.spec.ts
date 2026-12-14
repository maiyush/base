import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { BPM, createProcess, flowXml, resetBpm } from '#tests/bpm-fixtures'

/**
 * The process trash in the API suite (TOOL-04): what is in the trash is not
 * read, analyzed, edited nor applied (S-94b); sending twice or
 * restoring twice is 404; once deleted, it does not come back.
 */
describe('E2E BPM Modeler Trash', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  it('in the trash, everything except restore and delete answers 404; deleted disappears', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Ciclo', flowXml('Tarefa'))
    const at = `${BPM}/${id}`
    const call = (
      method: 'get' | 'put' | 'post' | 'patch' | 'delete',
      path: string,
      body?: object,
    ): supertest.Test => {
      const agent = supertest(kernel.server)
      return agent[method](path).set('Cookie', cookies).send(body)
    }

    const trashed = await call('patch', `${at}/trash`)
    const onTrash = [
      await call('patch', `${at}/trash`),
      await call('get', at),
      await call('post', `${at}/analyze`),
      await call('put', at, { title: 'x', xml: flowXml('Tarefa') }),
      await call('post', `${at}/apply`, { rows: [] }),
    ]
    const restored = await call('patch', `${at}/restore`)
    const again = await call('patch', `${at}/restore`)
    await call('patch', `${at}/trash`)
    const removed = await call('delete', at)
    const gone = await call('get', at)

    expect(trashed.body.trashed).toBe(true)
    for (const response of onTrash) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '404 BPM_PROCESS_NOT_FOUND',
      )
    }
    expect(restored.body.trashed).toBe(false)
    expect(`${again.statusCode} ${again.body.code}`).toBe(
      '404 BPM_PROCESS_NOT_FOUND',
    )
    expect(removed.statusCode).toBe(200)
    expect(`${gone.statusCode} ${gone.body.code}`).toBe(
      '404 BPM_PROCESS_NOT_FOUND',
    )
  })
})
