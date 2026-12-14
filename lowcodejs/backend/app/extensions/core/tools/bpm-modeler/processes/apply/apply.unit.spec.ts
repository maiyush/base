import { ACCESS_DENIAL, TABLE_ID_DENIAL } from '@lowcodejs/shared'
import type { AccessDenial, Table } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { left, right } from '#core/either'
import { UserFactory } from '#database/factories/user.factory'
import BpmnCodegenService from '#extensions/core/tools/bpm-modeler/bpmn-codegen.service'
import BpmnDiagramService from '#extensions/core/tools/bpm-modeler/bpmn-diagram.service'
import { BpmProcessMemoryRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.memory.repository'
import { BpmProcessRepository } from '#extensions/core/tools/bpm-modeler/repositories/bpm-process/bpm-process.repository'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import TablePurgeService from '#services/table-purge/table-purge.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { OWNER_ID, seedTable, tableMocks } from '#tests/table-fixtures'
import { seedUser } from '#tests/user-fixtures'

import BpmModelerProcessApplyUseCase from './apply.use-case'

/** start -> userTask "Pedido" -> serviceTask "Avisar" -> end */
const FLOW_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Proc_1" isExecutable="false">
    <bpmn:startEvent id="Start_1"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_1" name="Pedido"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:userTask>
    <bpmn:serviceTask id="Svc_1" name="Avisar"><bpmn:incoming>F2</bpmn:incoming><bpmn:outgoing>F3</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="End_1"><bpmn:incoming>F3</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="F1" sourceRef="Start_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="F2" sourceRef="Task_1" targetRef="Svc_1" />
    <bpmn:sequenceFlow id="F3" sourceRef="Svc_1" targetRef="End_1" />
  </bpmn:process>
</bpmn:definitions>`

/** Two user tasks, and a service task with no user task upstream. */
const SPLIT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_2" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Proc_2" isExecutable="false">
    <bpmn:startEvent id="Start_1"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_1" name="Pedido"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:userTask>
    <bpmn:serviceTask id="Svc_1" name="Avisar"><bpmn:incoming>F2</bpmn:incoming><bpmn:outgoing>F3</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:userTask id="Task_2" name="Revisar"><bpmn:incoming>F3</bpmn:incoming><bpmn:outgoing>F4</bpmn:outgoing></bpmn:userTask>
    <bpmn:endEvent id="End_1"><bpmn:incoming>F4</bpmn:incoming></bpmn:endEvent>
    <bpmn:startEvent id="Start_2"><bpmn:outgoing>G1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:serviceTask id="Svc_2" name="Solto"><bpmn:incoming>G1</bpmn:incoming><bpmn:outgoing>G2</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="End_2"><bpmn:incoming>G2</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="F1" sourceRef="Start_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="F2" sourceRef="Task_1" targetRef="Svc_1" />
    <bpmn:sequenceFlow id="F3" sourceRef="Svc_1" targetRef="Task_2" />
    <bpmn:sequenceFlow id="F4" sourceRef="Task_2" targetRef="End_1" />
    <bpmn:sequenceFlow id="G1" sourceRef="Start_2" targetRef="Svc_2" />
    <bpmn:sequenceFlow id="G2" sourceRef="Svc_2" targetRef="End_2" />
  </bpmn:process>
</bpmn:definitions>`

const ACTOR = OWNER_ID

type World = {
  readonly processes: BpmProcessMemoryRepository
  readonly tables: TableMemoryRepository
  readonly users: UserMemoryRepository
  /** The tables the actor may change, by id; any other is hidden. */
  readonly writable: Set<string>
  /** What `authorize(CREATE_TABLE)` answers; `null` allows. */
  createDenial: AccessDenial | null
  processId: string
}

async function world(xml: string = FLOW_XML): Promise<World> {
  const processes = new BpmProcessMemoryRepository()
  const process = await processes.create({
    title: 'Compras',
    xml,
    owner: ACTOR,
  })
  const users = new UserMemoryRepository()
  await seedUser(users, { id: ACTOR })
  return {
    processes,
    tables: new TableMemoryRepository(),
    users,
    writable: new Set<string>(),
    createDenial: null,
    processId: process._id,
  }
}

function setup(w: World): BpmModelerProcessApplyUseCase {
  const slug = configureServiceTest({
    service: SlugService,
    mocks: [provide(DateContract, new DateFake(new Date(0)))],
  })
  return configureServiceTest({
    service: BpmModelerProcessApplyUseCase,
    mocks: [
      ...tableMocks(w.tables, new FieldMemoryRepository()),
      provide(RowRepository, new RowMemoryRepository()),
      provide(
        BpmnDiagramService,
        configureServiceTest({ service: BpmnDiagramService }),
      ),
      provide(
        BpmnCodegenService,
        configureServiceTest({
          service: BpmnCodegenService,
          mocks: [provide(SlugService, slug)],
        }),
      ),
      provide(BpmProcessRepository, w.processes),
      provide(TableRepository, w.tables),
      provide(PermissionService, {
        accessToTableId: async (input: { readonly tableId: string }) => {
          const table = await w.tables.activeDetail(input.tableId)
          if (!table) return left(TABLE_ID_DENIAL.TABLE_NOT_FOUND)
          if (!w.writable.has(input.tableId))
            return left(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
          return right(table)
        },
        authorize: async () => {
          if (w.createDenial) return { allowed: false, denial: w.createDenial }
          return { allowed: true }
        },
      }),
      provide(UserRepository, w.users),
      provide(UserGroupAuthorityService, {
        isPrivileged: async (): Promise<boolean> => false,
      }),
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(TablePurgeService, {
        purge: async (table: Pick<Table, '_id'>): Promise<void> => {
          await w.tables.delete(table._id)
        },
      }),
    ],
  })
}

/** A table the actor owns and may change. */
function ownTable(w: World, overrides: Partial<Table> = {}): Table {
  const table = seedTable(w.tables, { slug: 'pedidos', ...overrides })
  w.writable.add(table._id)
  return table
}

const ROWS = [{ bpmnId: 'Task_1' }, { bpmnId: 'Svc_1' }]

describe('bpm-modeler > processes > apply', () => {
  it('maps the user task to the chosen table and writes the service code on it', async () => {
    const w = await world()
    const table = ownTable(w)

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1', config: { tableId: table._id } },
      { bpmnId: 'Svc_1' },
    ])

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.touchedMethods).toEqual([
      { tableSlug: 'pedidos', methodKey: 'afterSave' },
    ])
    const saved = await w.tables.activeDetail(table._id)
    expect(saved?.methods.afterSave.code).toContain('Svc_1')
    expect(
      (
        await w.processes.findOwnedDiagram({ id: w.processId, owner: ACTOR })
      )?.elements.map((element) => element.bpmnId),
    ).toEqual(['Task_1', 'Svc_1'])
  })

  it('without a table, creates one named after the user task', async () => {
    const w = await world()

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), ROWS)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.createdTables.map((table) => table.slug)).toEqual([
      'pedido',
    ])
  })

  it('answers 403 when the actor may not create the table', async () => {
    const w = await world()
    w.createDenial = ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), ROWS)

    expect(result.value).toMatchObject({ status: 403 })
  })

  it('answers 404 for a chosen table the actor does not reach', async () => {
    const w = await world()

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1', config: { tableId: '00000000000000000000ee09' } },
    ])

    expect(result.value).toMatchObject({
      status: 404,
      code: 'BPM_TABLE_NOT_FOUND',
    })
  })

  it('answers 403 for a chosen table the actor sees but may not change', async () => {
    const w = await world()
    const table = seedTable(w.tables, { slug: 'pedidos' })

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1', config: { tableId: table._id } },
    ])

    expect(result.value).toMatchObject({ status: 403 })
  })

  it('answers 403 when the code would land on a table of someone else', async () => {
    const w = await world()
    const table = ownTable(w, { owner: UserFactory.makeUser({ _id: 'outro' }) })

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1', config: { tableId: table._id } },
      { bpmnId: 'Svc_1' },
    ])

    expect(result.value).toMatchObject({
      status: 403,
      code: 'BPM_TABLE_METHODS_FORBIDDEN',
    })
  })

  it('answers 422 for a service task with no mapped user task upstream', async () => {
    const w = await world()

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1', enabled: false },
      { bpmnId: 'Svc_1' },
    ])

    expect(result.value).toMatchObject({
      status: 422,
      code: 'BPM_SOURCE_TABLE_MISSING',
    })
  })

  it('answers 404 for a process of another owner', async () => {
    const w = await world()

    const result = await setup(w).execute(w.processId, actorOf('bob'), ROWS)

    expect(result.value).toMatchObject({
      status: 404,
      code: 'BPM_PROCESS_NOT_FOUND',
    })
  })

  it('answers 422 when the stored XML does not parse', async () => {
    const w = await world('<nao-e-bpmn')

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), ROWS)

    expect(result.value).toMatchObject({ status: 422, code: 'BPM_XML_INVALID' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const w = await world()
    const failing = new (class extends BpmProcessMemoryRepository {
      override findOwnedDiagram(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup({ ...w, processes: failing }).execute(
      w.processId,
      actorOf(ACTOR),
      ROWS,
    )

    expect(result.value).toMatchObject({ status: 500, code: 'BPM_APPLY_ERROR' })
  })

  // Mongo runs without a transaction (DECISIONS #69): what the apply wrote
  // before the failure is undone by hand (backend.md §4.2).
  it('a later row that fails removes the table the apply created', async () => {
    const w = await world(SPLIT_XML)

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1' },
      { bpmnId: 'Task_2', config: { tableId: '00000000000000000000ee09' } },
    ])

    expect(result.value).toMatchObject({ status: 404 })
    expect(await w.tables.slugsStartingWith('pedido')).toEqual([])
  })

  it('a later row that fails puts back the code written in an existing table', async () => {
    const w = await world(SPLIT_XML)
    const table = ownTable(w, {
      methods: {
        beforeSave: { code: null },
        afterSave: { code: '// original' },
        onLoad: { code: null },
      },
    })

    const result = await setup(w).execute(w.processId, actorOf(ACTOR), [
      { bpmnId: 'Task_1', config: { tableId: table._id } },
      { bpmnId: 'Svc_1' },
      { bpmnId: 'Svc_2' },
    ])

    expect(result.value).toMatchObject({
      status: 422,
      code: 'BPM_SOURCE_TABLE_MISSING',
    })
    const saved = await w.tables.activeDetail(table._id)
    expect(saved?.methods.afterSave.code).toBe('// original')
  })
})
