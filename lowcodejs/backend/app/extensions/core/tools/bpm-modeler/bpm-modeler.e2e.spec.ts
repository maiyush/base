import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  expectCapabilityGate,
} from '#tests/auth-fixtures'
import {
  BPM,
  MISSING_PROCESS_ID,
  resetBpm,
  SEND_FLOW_XML,
} from '#tests/bpm-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1" />
  </bpmn:process>
</bpmn:definitions>`

/** The same flow with the sendTask renamed and the gateway removed. */
const EDITED_XML = SEND_FLOW_XML.replace(
  'name="Enviar email"',
  'name="Avisar vendedor"',
)
  .replace(/<bpmn:exclusiveGateway[\s\S]*?<\/bpmn:exclusiveGateway>/, '')
  .replace(
    '<bpmn:outgoing>Flow_3</bpmn:outgoing></bpmn:sendTask>',
    '<bpmn:outgoing>Flow_4</bpmn:outgoing></bpmn:sendTask>',
  )
  .replace(
    '<bpmn:sequenceFlow id="Flow_3" sourceRef="Send_1" targetRef="Gateway_1" />',
    '',
  )
  .replace(
    'sourceRef="Gateway_1" targetRef="End_1"',
    'sourceRef="Send_1" targetRef="End_1"',
  )

describe('E2E BPM Modeler Controller', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  describe('CRUD + trash', () => {
    it('creates, lists, shows, updates, sends to the trash, restores and deletes', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const created = await supertest(kernel.server)
        .post('/tools/bpm-modeler')
        .set('Cookie', cookies)
        .send({ title: 'Atendimento ao cliente', xml: XML })

      expect(created.statusCode).toBe(201)
      expect(created.body.title).toBe('Atendimento ao cliente')
      expect(created.body.owner._id).toBe(user._id.toString())
      expect(created.body.elements).toEqual([])
      const id: string = created.body._id

      const listed = await supertest(kernel.server)
        .get('/tools/bpm-modeler')
        .set('Cookie', cookies)

      expect(listed.statusCode).toBe(200)
      expect(listed.body.meta.total).toBe(1)
      expect(listed.body.data[0]._id).toBe(id)
      // The grid does not load the diagram.
      expect(listed.body.data[0].xml).toBe('')

      const shown = await supertest(kernel.server)
        .get(`/tools/bpm-modeler/${id}`)
        .set('Cookie', cookies)

      expect(shown.statusCode).toBe(200)
      expect(shown.body.xml).toBe(XML)

      const updated = await supertest(kernel.server)
        .put(`/tools/bpm-modeler/${id}`)
        .set('Cookie', cookies)
        .send({ title: 'Atendimento', xml: XML })

      expect(updated.statusCode).toBe(200)
      expect(updated.body.title).toBe('Atendimento')

      const trashed = await supertest(kernel.server)
        .patch(`/tools/bpm-modeler/${id}/trash`)
        .set('Cookie', cookies)

      expect(trashed.statusCode).toBe(200)
      expect(trashed.body.trashed).toBe(true)

      const hidden = await supertest(kernel.server)
        .get('/tools/bpm-modeler')
        .set('Cookie', cookies)
      expect(hidden.body.meta.total).toBe(0)

      const inTrash = await supertest(kernel.server)
        .get('/tools/bpm-modeler?trashed=true')
        .set('Cookie', cookies)
      expect(inTrash.body.meta.total).toBe(1)

      // Deleting what is not in the trash is refused.
      const restored = await supertest(kernel.server)
        .patch(`/tools/bpm-modeler/${id}/restore`)
        .set('Cookie', cookies)
      expect(restored.statusCode).toBe(200)
      expect(restored.body.trashed).toBe(false)

      const refused = await supertest(kernel.server)
        .delete(`/tools/bpm-modeler/${id}`)
        .set('Cookie', cookies)
      expect(refused.statusCode).toBe(404)

      await supertest(kernel.server)
        .patch(`/tools/bpm-modeler/${id}/trash`)
        .set('Cookie', cookies)

      const removed = await supertest(kernel.server)
        .delete(`/tools/bpm-modeler/${id}`)
        .set('Cookie', cookies)
      expect(removed.statusCode).toBe(200)
      expect(await stores.bpmProcess.collection().countDocuments({})).toBe(0)
    })
  })

  describe('capacidade', () => {
    expectCapabilityGate({
      request: (cookies) =>
        supertest(kernel.server)
          .get('/tools/bpm-modeler')
          .set('Cookie', cookies),
      allowed: ['USE_BPM_MODELER'],
    })
  })

  describe('mapeamento', () => {
    it('analyzes, applies, creates the table, stores the block and reacts to the diagram edit', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await supertest(kernel.server)
        .post('/tools/bpm-modeler')
        .set('Cookie', cookies)
        .send({ title: 'Pedido', xml: SEND_FLOW_XML })
      const id: string = created.body._id

      const analyzed = await supertest(kernel.server)
        .post(`/tools/bpm-modeler/${id}/analyze`)
        .set('Cookie', cookies)

      expect(analyzed.statusCode).toBe(200)
      type Row = {
        bpmnId: string
        state: string
        sourceBpmnId: string | null
        element: { config: { tableSlug: string | null } } | null
      }
      const byId = (rows: Array<Row>, bpmnId: string): Row | undefined =>
        rows.find((row) => row.bpmnId === bpmnId)
      expect(analyzed.body.rows).toHaveLength(3)
      expect(byId(analyzed.body.rows, 'Task_1')?.state).toBe('new')
      expect(byId(analyzed.body.rows, 'Send_1')?.sourceBpmnId).toBe('Task_1')
      expect(byId(analyzed.body.rows, 'Gateway_1')?.sourceBpmnId).toBe('Task_1')

      const applied = await supertest(kernel.server)
        .post(`/tools/bpm-modeler/${id}/apply`)
        .set('Cookie', cookies)
        .send({
          rows: [
            { bpmnId: 'Task_1', config: { action: 'both' } },
            { bpmnId: 'Send_1', config: { kind: 'email' } },
            { bpmnId: 'Gateway_1' },
          ],
        })

      expect(applied.statusCode).toBe(200)
      expect(applied.body.createdTables).toHaveLength(1)
      expect(applied.body.createdTables[0].slug).toBe('abrir-solicitacao')
      expect(applied.body.touchedMethods).toEqual([
        { tableSlug: 'abrir-solicitacao', methodKey: 'afterSave' },
        { tableSlug: 'abrir-solicitacao', methodKey: 'beforeSave' },
      ])

      const table = await orFail(
        stores.tables.collection().findOne({ slug: 'abrir-solicitacao' }),
      )
      expect(table.methods.afterSave.code).toContain('// @bpmn:Send_1 start')
      expect(table.methods.afterSave.code).toContain('email.send(')
      expect(table.methods.beforeSave.code).toContain(
        '// @bpmn:Gateway_1 start',
      )
      expect(table.methods.beforeSave.code).toContain("decisao === 'Sim'")

      const again = await supertest(kernel.server)
        .post(`/tools/bpm-modeler/${id}/analyze`)
        .set('Cookie', cookies)
      expect(
        again.body.rows.every(
          (row: { state: string }) => row.state === 'mapped',
        ),
      ).toBe(true)
      expect(byId(again.body.rows, 'Task_1')?.element?.config.tableSlug).toBe(
        'abrir-solicitacao',
      )

      // Diagrama editado: sendTask renomeada (changed), gateway removido (missing).
      await supertest(kernel.server)
        .put(`/tools/bpm-modeler/${id}`)
        .set('Cookie', cookies)
        .send({ title: 'Pedido', xml: EDITED_XML })

      const edited = await supertest(kernel.server)
        .post(`/tools/bpm-modeler/${id}/analyze`)
        .set('Cookie', cookies)
      expect(byId(edited.body.rows, 'Send_1')?.state).toBe('changed')
      expect(byId(edited.body.rows, 'Gateway_1')?.state).toBe('missing')

      // Removing the gateway deletes the record and the beforeSave block.
      const removed = await supertest(kernel.server)
        .post(`/tools/bpm-modeler/${id}/apply`)
        .set('Cookie', cookies)
        .send({
          rows: [{ bpmnId: 'Gateway_1', remove: true }, { bpmnId: 'Send_1' }],
        })
      expect(removed.statusCode).toBe(200)
      expect(
        removed.body.elements.map((e: { bpmnId: string }) => e.bpmnId).sort(),
      ).toEqual(['Send_1', 'Task_1'])

      const after = await orFail(
        stores.tables.collection().findOne({ slug: 'abrir-solicitacao' }),
      )
      expect(after.methods.beforeSave.code).not.toContain('@bpmn:Gateway_1')
      expect(after.methods.afterSave.code).toContain('// Avisar vendedor')
    })
  })
})

/**
 * The by-id routes in the API suite (TOOL-04), across the eight at once:
 * malformed id 422, non-existent 404, visitor 401. Each action's own spec
 * covers its uniform 404 against another account's process (S-94).
 */
describe('E2E BPM Modeler id routes', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  type Route = ['get' | 'put' | 'post' | 'patch' | 'delete', string, object?]

  function routes(id: string): Route[] {
    return [
      ['get', `${BPM}/${id}`],
      ['put', `${BPM}/${id}`, { title: 't', xml: XML }],
      ['delete', `${BPM}/${id}`],
      ['post', `${BPM}/${id}/analyze`],
      ['post', `${BPM}/${id}/apply`, { rows: [] }],
      ['patch', `${BPM}/${id}/restore`],
      ['post', `${BPM}/${id}/suggest`],
      ['patch', `${BPM}/${id}/trash`],
    ]
  }

  async function statuses(cookies: string[], id: string): Promise<string[]> {
    const out: string[] = []
    for (const [method, path, body] of routes(id)) {
      const agent = supertest(kernel.server)
      const response = await agent[method](path)
        .set('Cookie', cookies)
        .send(body)
      out.push(`${response.statusCode} ${response.body.code}`)
    }
    return out
  }

  it('malformed 422, missing 404 and visitor 401 on the eight routes', async () => {
    const { cookies } = await createAuthenticatedUser()

    const malformed = await statuses(cookies, 'abc')
    const missing = await statuses(cookies, MISSING_PROCESS_ID)
    const anonymous = await statuses([], MISSING_PROCESS_ID)

    expect(new Set(malformed)).toEqual(new Set(['422 VALIDATION_ERROR']))
    expect(new Set(missing)).toEqual(new Set(['404 BPM_PROCESS_NOT_FOUND']))
    expect(new Set(anonymous)).toEqual(new Set(['401 AUTHENTICATION_REQUIRED']))
  })
})
