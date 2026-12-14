import supertest from 'supertest'
import { expect } from 'vitest'

import { kernel } from '#start/kernel'
import type { AuthenticatedUser } from '#tests/auth-fixtures'
import { createAuthenticatedUserInGroup } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

/** Base of the modeler routes. */
export const BPM = '/tools/bpm-modeler'

/** A well-formed process id that no process has. */
export const MISSING_PROCESS_ID = '507f1f77bcf86cd799439011'

/** Processes deleted, tables and accounts reset. */
export async function resetBpm(): Promise<void> {
  await stores.bpmProcess.collection().deleteMany({})
  await resetTableSuite({ dynamic: true })
}

function bpmn(id: string, body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_${id}" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Proc_${id}" isExecutable="false">${body}
  </bpmn:process>
</bpmn:definitions>`
}

/** start -> userTask `taskName` -> exclusiveGateway -> serviceTask "Avisar" -> end */
export function flowXml(taskName: string): string {
  return bpmn(
    'flow',
    `
    <bpmn:startEvent id="Start_1"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_1" name="${taskName}"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:userTask>
    <bpmn:exclusiveGateway id="Gw_1" name="Ok?"><bpmn:incoming>F2</bpmn:incoming><bpmn:outgoing>F3</bpmn:outgoing></bpmn:exclusiveGateway>
    <bpmn:serviceTask id="Svc_1" name="Avisar"><bpmn:incoming>F3</bpmn:incoming><bpmn:outgoing>F4</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="End_1"><bpmn:incoming>F4</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="F1" sourceRef="Start_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="F2" sourceRef="Task_1" targetRef="Gw_1" />
    <bpmn:sequenceFlow id="F3" sourceRef="Gw_1" targetRef="Svc_1" />
    <bpmn:sequenceFlow id="F4" sourceRef="Svc_1" targetRef="End_1" />`,
  )
}

/** Start -> Open request (userTask) -> Send email (sendTask) -> Approved? -> End */
export const SEND_FLOW_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_2" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_2" isExecutable="false">
    <bpmn:startEvent id="Start_1"><bpmn:outgoing>Flow_1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_1" name="Abrir solicitação"><bpmn:incoming>Flow_1</bpmn:incoming><bpmn:outgoing>Flow_2</bpmn:outgoing></bpmn:userTask>
    <bpmn:sendTask id="Send_1" name="Enviar email"><bpmn:incoming>Flow_2</bpmn:incoming><bpmn:outgoing>Flow_3</bpmn:outgoing></bpmn:sendTask>
    <bpmn:exclusiveGateway id="Gateway_1" name="Aprovado?"><bpmn:incoming>Flow_3</bpmn:incoming><bpmn:outgoing>Flow_4</bpmn:outgoing></bpmn:exclusiveGateway>
    <bpmn:endEvent id="End_1"><bpmn:incoming>Flow_4</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="Start_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_1" targetRef="Send_1" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Send_1" targetRef="Gateway_1" />
    <bpmn:sequenceFlow id="Flow_4" name="Sim" sourceRef="Gateway_1" targetRef="End_1" />
  </bpmn:process>
</bpmn:definitions>`

/** start -> serviceTask without an upstream userTask -> end */
export const ORPHAN_XML = bpmn(
  'orphan',
  `
    <bpmn:startEvent id="S2"><bpmn:outgoing>G1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:serviceTask id="Svc_2" name="Sozinho"><bpmn:incoming>G1</bpmn:incoming><bpmn:outgoing>G2</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="E2"><bpmn:incoming>G2</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="G1" sourceRef="S2" targetRef="Svc_2" />
    <bpmn:sequenceFlow id="G2" sourceRef="Svc_2" targetRef="E2" />`,
)

/**
 * userTask `taskName` -> serviceTask (with upstream) and, on a second branch, an
 * orphan serviceTask: the apply fails after the first block.
 */
export function mixedXml(taskName: string): string {
  return bpmn(
    'mixed',
    `
    <bpmn:startEvent id="St_A"><bpmn:outgoing>M1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_A" name="${taskName}"><bpmn:incoming>M1</bpmn:incoming><bpmn:outgoing>M2</bpmn:outgoing></bpmn:userTask>
    <bpmn:serviceTask id="Svc_A" name="Com Montante"><bpmn:incoming>M2</bpmn:incoming><bpmn:outgoing>M3</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="En_A"><bpmn:incoming>M3</bpmn:incoming></bpmn:endEvent>
    <bpmn:startEvent id="St_B"><bpmn:outgoing>M4</bpmn:outgoing></bpmn:startEvent>
    <bpmn:serviceTask id="Svc_B" name="Orfa"><bpmn:incoming>M4</bpmn:incoming><bpmn:outgoing>M5</bpmn:outgoing></bpmn:serviceTask>
    <bpmn:endEvent id="En_B"><bpmn:incoming>M5</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="M1" sourceRef="St_A" targetRef="Task_A" />
    <bpmn:sequenceFlow id="M2" sourceRef="Task_A" targetRef="Svc_A" />
    <bpmn:sequenceFlow id="M3" sourceRef="Svc_A" targetRef="En_A" />
    <bpmn:sequenceFlow id="M4" sourceRef="St_B" targetRef="Svc_B" />
    <bpmn:sequenceFlow id="M5" sourceRef="Svc_B" targetRef="En_B" />`,
  )
}

/**
 * A process saved before the save checked the XML: created valid through the
 * route, then the XML is overwritten in the store, which is how an old process
 * reaches analyze, apply and suggest broken.
 */
export async function createBrokenProcess(
  cookies: string[],
  title: string,
  xml: string,
): Promise<string> {
  const id = await createProcess(cookies, title, flowXml('Tarefa'))
  await stores.bpmProcess.collection().updateOne({ _id: id }, { $set: { xml } })
  return id
}

/** Creates a process through the route (201 checked) and returns the `_id`. */
export async function createProcess(
  cookies: string[],
  title: string,
  xml: string,
): Promise<string> {
  const created = await supertest(kernel.server)
    .post(BPM)
    .set('Cookie', cookies)
    .send({ title, xml })
  expect(created.statusCode).toBe(201)
  return created.body._id
}

/**
 * Another account holding only the modeler capability: the processes of the
 * main actor are outside its scope (S-94).
 */
export function createOtherModeler(): Promise<AuthenticatedUser> {
  return createAuthenticatedUserInGroup({
    groupSlug: 'modelador-alheio',
    groupName: 'Modelador',
    permissionSlugs: ['USE_BPM_MODELER'],
    email: 'modelador-alheio@lowcodejs.test',
  })
}

/**
 * Uniform 404 (`backend.md` §4.6): a missing id and a process outside the
 * actor's scope answer the very same status and `code`, so the response does
 * not reveal that the process exists.
 */
export function expectUniformNotFound(
  missing: supertest.Response,
  foreign: supertest.Response,
): void {
  expect(`${missing.statusCode} ${missing.body.code}`).toBe(
    '404 BPM_PROCESS_NOT_FOUND',
  )
  expect(`${foreign.statusCode} ${foreign.body.code}`).toBe(
    '404 BPM_PROCESS_NOT_FOUND',
  )
}
