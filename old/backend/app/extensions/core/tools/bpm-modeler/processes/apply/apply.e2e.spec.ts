import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import {
  BPM,
  createBrokenProcess,
  createOtherModeler,
  createProcess,
  expectUniformNotFound,
  flowXml,
  MISSING_PROCESS_ID,
  mixedXml,
  ORPHAN_XML,
  resetBpm,
  SEND_FLOW_XML,
} from '#tests/bpm-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { grantGroup, seedTable } from '#tests/table-seed-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Applying the mapping in the API suite (TOOL-04): the service task becomes a
 * block in the created table's afterSave and unchecking it deletes the block; a table
 * the actor does not see or that does not exist is 404 without creating anything; a service
 * without upstream, invalid slug, XML that is not BPMN and a body outside the schema are refused;
 * a failure halfway undoes the stored block (and the table it created);
 * without CREATE_TABLE, 403; writing code into a table the actor does not own
 * is 403; a missing process and the process of another account answer the
 * same 404.
 */
describe('E2E BPM Modeler Apply', () => {
  beforeEach(async () => {
    await resetBpm()
  })

  function apply(cookies: string[], id: string, body: object): supertest.Test {
    return supertest(kernel.server)
      .post(`${BPM}/${id}/apply`)
      .set('Cookie', cookies)
      .send(body)
  }

  async function afterSave(slug: string): Promise<string> {
    const table = await stores.tables.collection().findOne({ slug })
    return table?.methods?.afterSave?.code ?? ''
  }

  it('creates the task table, stores the notify in afterSave and unchecking deletes the block', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Compras', flowXml('Solicitar'))

    const applied = await apply(cookies, id, {
      rows: [
        { bpmnId: 'Task_1', enabled: true, config: {} },
        { bpmnId: 'Svc_1', enabled: true, config: { kind: 'notify' } },
      ],
    })
    const created: Array<{ name: string; slug: string }> =
      applied.body.createdTables
    const code = await afterSave('solicitar')
    const owner = await stores.tables
      .collection()
      .findOne({ slug: 'solicitar' })
    const off = await apply(cookies, id, {
      rows: [{ bpmnId: 'Svc_1', enabled: false }],
    })

    expect(applied.statusCode).toBe(200)
    expect(created.map((table) => table.name)).toEqual(['Solicitar'])
    expect(applied.body.touchedMethods).toContainEqual({
      tableSlug: 'solicitar',
      methodKey: 'afterSave',
    })
    expect(code).toContain('// @bpmn:Svc_1 start')
    expect(code).toContain('notify.send(')
    expect(String(owner?.owner)).toBe(user._id)
    expect(off.statusCode).toBe(200)
    expect(await afterSave('solicitar')).not.toContain('@bpmn:Svc_1')
  })

  it('hidden or non-existent table 404 without creating anything; no upstream, invalid slug and body outside the schema 422', async () => {
    const owner = await createAuthenticatedUser()
    const hidden = await provisionTable(owner.cookies, 'Privada')
    const modeler = await createAuthenticatedUserInGroup({
      groupSlug: 'modelador',
      groupName: 'Modelador',
      permissionSlugs: ['USE_BPM_MODELER', 'CREATE_TABLE'],
      email: 'modelador@lowcodejs.test',
    })
    const id = await createProcess(modeler.cookies, 'Neg', flowXml('Tarefa'))
    const orphan = await createProcess(modeler.cookies, 'Orfa', ORPHAN_XML)
    const badSlug = await createProcess(modeler.cookies, 'Slug', flowXml('!!!'))
    const tablesBefore = await stores.tables.collection().countDocuments({})

    const responses = [
      await apply(modeler.cookies, id, {
        rows: [{ bpmnId: 'Task_1', config: { tableId: hidden._id } }],
      }),
      await apply(modeler.cookies, id, {
        rows: [
          { bpmnId: 'Task_1', config: { tableId: MISSING_ID } },
          { bpmnId: 'Svc_1', config: { kind: 'notify' } },
        ],
      }),
      await apply(modeler.cookies, orphan, {
        rows: [{ bpmnId: 'Svc_2', config: { kind: 'notify' } }],
      }),
      await apply(modeler.cookies, badSlug, { rows: [{ bpmnId: 'Task_1' }] }),
    ]
    const tablesAfter = await stores.tables.collection().countDocuments({})
    const invalid = [
      {},
      { rows: 'x' },
      { rows: [{ bpmnId: '' }] },
      { rows: [{ bpmnId: 'Task_1', config: { tableId: 'abc' } }] },
      { rows: [{ bpmnId: 'Task_1', config: { kind: 'sms' } }] },
    ]

    expect(
      responses.map(
        (response) => `${response.statusCode} ${response.body.code}`,
      ),
    ).toEqual([
      '404 BPM_TABLE_NOT_FOUND',
      '404 BPM_TABLE_NOT_FOUND',
      '422 BPM_SOURCE_TABLE_MISSING',
      '422 INVALID_TABLE_SLUG',
    ])
    expect(tablesAfter).toBe(tablesBefore)
    for (const body of invalid) {
      const response = await apply(modeler.cookies, id, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe('422 VALIDATION_ERROR')
    }
  })

  it('XML that is not BPMN 422; an invalid form-js field key does not become 500', async () => {
    const { cookies } = await createAuthenticatedUser()
    const broken = await createBrokenProcess(
      cookies,
      'Xml Ruim',
      'isto nao e bpmn',
    )
    const id = await createProcess(cookies, 'Form', flowXml('Tarefa'))

    const xml = await apply(cookies, broken, { rows: [] })
    const form = await apply(cookies, id, {
      rows: [
        {
          bpmnId: 'Task_1',
          config: {
            formSchema: {
              components: [{ type: 'textfield', key: '$$$', label: '$$$' }],
            },
          },
        },
      ],
    })

    expect(`${xml.statusCode} ${xml.body.code}`).toBe('422 BPM_XML_INVALID')
    expect(form.statusCode).toBeLessThan(500)
  })

  it('a failure halfway undoes the block stored in the existing table', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Misto', mixedXml('Existente'))
    const target = await provisionTable(cookies, 'Alvo Bpm')

    const response = await apply(cookies, id, {
      rows: [
        { bpmnId: 'Task_A', config: { tableId: target._id } },
        { bpmnId: 'Svc_A', config: { kind: 'notify' } },
        { bpmnId: 'Svc_B', config: { kind: 'notify' } },
      ],
    })

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 BPM_SOURCE_TABLE_MISSING',
    )
    expect(await afterSave(target.slug)).not.toContain('@bpmn:Svc_A')
  })

  it('creating a table without CREATE_TABLE is denied', async () => {
    await createAuthenticatedUser()
    const modeler = await createAuthenticatedUserInGroup({
      groupSlug: 'modelador-sem-create',
      groupName: 'Modelador',
      permissionSlugs: ['USE_BPM_MODELER'],
      email: 'modelador-sem-create@lowcodejs.test',
    })
    const id = await createProcess(modeler.cookies, 'Cria', flowXml('Nova'))

    const response = await apply(modeler.cookies, id, {
      rows: [{ bpmnId: 'Task_1' }],
    })

    expect(response.statusCode).toBe(403)
  })

  it('creates the table with the fields of the form-js form', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Com formulário', SEND_FLOW_XML)

    const applied = await apply(cookies, id, {
      rows: [
        {
          bpmnId: 'Task_1',
          config: {
            formSchema: {
              components: [
                {
                  type: 'textfield',
                  key: 'assunto',
                  label: 'Assunto',
                  validate: { required: true },
                },
                {
                  type: 'select',
                  key: 'prioridade',
                  label: 'Prioridade',
                  values: [
                    { label: 'Alta', value: 'alta' },
                    { label: 'Baixa', value: 'baixa' },
                  ],
                },
                { type: 'checkbox', key: 'status', label: 'Urgente' },
                { type: 'button', key: 'enviar', label: 'Enviar' },
              ],
            },
          },
        },
      ],
    })

    expect(applied.statusCode).toBe(200)
    const table = await orFail(
      stores.tables.collection().findOne({ slug: 'abrir-solicitacao' }),
    )
    const fields = await stores.fields.list({
      _id: { $in: table.fields.map((field: unknown) => String(field)) },
    })
    const slugs = fields
      .filter((f) => !f.native)
      .map((f) => f.slug)
      .sort()
    expect(slugs).toEqual(['assunto', 'prioridade', 'status-campo'])
    const prioridade = fields.find((f) => f.slug === 'prioridade')
    expect(prioridade?.dropdown.map((o) => o.label)).toEqual(['Alta', 'Baixa'])
    expect(fields.find((f) => f.slug === 'assunto')?.required).toBe(true)
  })

  it('undoes the created table when a later row fails', async () => {
    const { cookies } = await createAuthenticatedUser()
    // A second userTask pointing to a table that does not exist: fails
    // after the first one has already created its own.
    const xml = SEND_FLOW_XML.replace(
      '<bpmn:sendTask id="Send_1" name="Enviar email">',
      '<bpmn:userTask id="Send_1" name="Revisar">',
    ).replace('</bpmn:sendTask>', '</bpmn:userTask>')
    const id = await createProcess(cookies, 'Compensação', xml)

    const applied = await apply(cookies, id, {
      rows: [
        { bpmnId: 'Task_1' },
        { bpmnId: 'Send_1', config: { tableId: MISSING_ID } },
      ],
    })

    expect(applied.statusCode).toBe(404)
    expect(applied.body.code).toBe('BPM_TABLE_NOT_FOUND')
    expect(
      await stores.tables
        .collection()
        .countDocuments({ slug: 'abrir-solicitacao' }),
    ).toBe(0)
    const process = await orFail(
      stores.bpmProcess.collection().findOne({ _id: id }),
    )
    expect(process.elements).toHaveLength(0)
  })

  it('re-maps the vanished record to the new element, keeping the config', async () => {
    const { cookies } = await createAuthenticatedUser()
    const id = await createProcess(cookies, 'Re-map', SEND_FLOW_XML)

    await apply(cookies, id, {
      rows: [
        { bpmnId: 'Task_1' },
        { bpmnId: 'Send_1', config: { kind: 'notify' } },
      ],
    })

    // The sendTask got another id in the diagram (recreated in the editor).
    await supertest(kernel.server)
      .put(`${BPM}/${id}`)
      .set('Cookie', cookies)
      .send({
        title: 'Re-map',
        xml: SEND_FLOW_XML.replace(/Send_1/g, 'Send_9'),
      })

    const applied = await apply(cookies, id, {
      rows: [
        { bpmnId: 'Task_1' },
        { bpmnId: 'Send_1', remapTo: 'Send_9' },
        // The new element's own row arrives with defaults and is ignored.
        { bpmnId: 'Send_9', config: { kind: 'email' } },
        { bpmnId: 'Gateway_1' },
      ],
    })

    expect(applied.statusCode).toBe(200)
    const send = applied.body.elements.find(
      (element: { bpmnId: string }) => element.bpmnId === 'Send_9',
    )
    expect(send.config.kind).toBe('notify')
    expect(
      applied.body.elements.some(
        (element: { bpmnId: string }) => element.bpmnId === 'Send_1',
      ),
    ).toBe(false)

    const code = await afterSave('abrir-solicitacao')
    expect(code).toContain('@bpmn:Send_9 start')
    expect(code).toContain('notify.send(')
    expect(code).not.toContain('@bpmn:Send_1')
  })

  /**
   * On `PUT /tables/:slug` only the owner or a privileged user
   * changes `methods` (F-007); BPM accepted UPDATE_TABLE by group binding.
   */
  it('refuses to write code for a non-owner holding UPDATE_TABLE by binding', async () => {
    const master = await createAuthenticatedUser()
    const modelador = await createAuthenticatedUserInGroup({
      groupSlug: 'modelador-binding',
      groupName: 'Modelador',
      // The binding only grants what the global closure also has (decision #44):
      // without VIEW_TABLE/UPDATE_TABLE here the table does not even show up (404)
      // and the test would not reach the code refusal.
      permissionSlugs: ['USE_BPM_MODELER', 'VIEW_TABLE', 'UPDATE_TABLE'],
      email: 'modelador-binding@lowcodejs.test',
    })
    const { table } = await seedTable({
      owner: master.user._id,
      slug: 'do-master-binding',
    })
    await grantGroup(String(table._id), 'modelador-binding', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.UPDATE_TABLE,
    ])
    const id = await createProcess(modelador.cookies, 'Binding', SEND_FLOW_XML)

    const applied = await apply(modelador.cookies, id, {
      rows: [
        { bpmnId: 'Task_1', config: { tableId: String(table._id) } },
        { bpmnId: 'Send_1' },
      ],
    })

    expect(applied.statusCode).toBe(403)
    expect(applied.body.code).toBe('BPM_TABLE_METHODS_FORBIDDEN')
    expect(await afterSave('do-master-binding')).not.toContain('@bpmn')
  })

  /**
   * Downstream rows resolve the table by the stored slug and wrote
   * code with no check when the userTask row was left out of the request.
   */
  it('re-checks the table resolved from the stored slug at write time', async () => {
    const master = await createAuthenticatedUser()
    const modelador = await createAuthenticatedUserInGroup({
      groupSlug: 'modelador-slug',
      groupName: 'Modelador',
      permissionSlugs: ['USE_BPM_MODELER'],
      email: 'modelador-slug@lowcodejs.test',
    })
    const { table: mapped } = await seedTable({
      owner: modelador.user._id,
      slug: 'do-modelador',
    })
    const id = await createProcess(
      modelador.cookies,
      'Slug guardado',
      SEND_FLOW_XML,
    )

    const first = await apply(modelador.cookies, id, {
      rows: [{ bpmnId: 'Task_1', config: { tableId: String(mapped._id) } }],
    })
    expect(first.statusCode).toBe(200)

    // The table moves to another owner: the modeler keeps no right to its scripts.
    await stores.tables
      .collection()
      .updateOne({ _id: mapped._id }, { $set: { owner: master.user._id } })

    const again = await apply(modelador.cookies, id, {
      rows: [{ bpmnId: 'Send_1' }],
    })

    expect(again.statusCode).toBe(403)
    expect(again.body.code).toBe('BPM_TABLE_METHODS_FORBIDDEN')
    expect(await afterSave('do-modelador')).not.toContain('@bpmn')
  })

  it('a missing id and the process of another account answer the same 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createOtherModeler()
    const id = await createProcess(cookies, 'Do Dono', flowXml('Tarefa'))
    const body = { rows: [{ bpmnId: 'Task_1' }] }
    const tablesBefore = await stores.tables.collection().countDocuments({})

    expectUniformNotFound(
      await apply(cookies, MISSING_PROCESS_ID, body),
      await apply(other.cookies, id, body),
    )
    expect(await stores.tables.collection().countDocuments({})).toBe(
      tablesBefore,
    )
  })
})
