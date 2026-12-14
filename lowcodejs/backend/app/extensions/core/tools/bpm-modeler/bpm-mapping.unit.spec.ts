import { runInNewContext } from 'node:vm'

import { describe, expect, it } from 'vitest'

import { fromContainer } from '#tests/di-fixtures'

import BpmnCodegenService from './bpmn-codegen.service'
import BpmnDiagramService from './bpmn-diagram.service'

// The real graph, through the same production registry (`di-registry`), which also
// scans `app/extensions/`.
const diagram = fromContainer<BpmnDiagramService>(BpmnDiagramService)
const codegen = fromContainer<BpmnCodegenService>(BpmnCodegenService)

const DMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="Definitions_1" name="Desconto" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_1" name="Desconto">
    <decisionTable id="DecisionTable_1" hitPolicy="FIRST">
      <input id="Input_1" label="Tipo de cliente"><inputExpression id="InputExpression_1" typeRef="string"><text>tipo</text></inputExpression></input>
      <input id="Input_2" label="Valor"><inputExpression id="InputExpression_2" typeRef="number"><text>valor</text></inputExpression></input>
      <output id="Output_1" label="Desconto" name="desconto" typeRef="number" />
      <rule id="Rule_1">
        <inputEntry id="I1"><text>"vip"</text></inputEntry>
        <inputEntry id="I2"><text>&gt; 1000</text></inputEntry>
        <outputEntry id="O1"><text>20</text></outputEntry>
      </rule>
      <rule id="Rule_2">
        <inputEntry id="I3"><text>"vip","ouro"</text></inputEntry>
        <inputEntry id="I4"><text>-</text></inputEntry>
        <outputEntry id="O2"><text>10</text></outputEntry>
      </rule>
      <rule id="Rule_3">
        <inputEntry id="I5"><text>[1..5]</text></inputEntry>
        <inputEntry id="I6"><text></text></inputEntry>
        <outputEntry id="O3"><text>0</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>`

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="Start_1"><bpmn:outgoing>Flow_1</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_1" name="Abrir solicitação"><bpmn:incoming>Flow_1</bpmn:incoming><bpmn:outgoing>Flow_2</bpmn:outgoing></bpmn:userTask>
    <bpmn:manualTask id="Manual_1" name="Entregar papel"><bpmn:incoming>Flow_2</bpmn:incoming><bpmn:outgoing>Flow_3</bpmn:outgoing></bpmn:manualTask>
    <bpmn:sendTask id="Send_1" name="Enviar email"><bpmn:incoming>Flow_3</bpmn:incoming><bpmn:outgoing>Flow_4</bpmn:outgoing></bpmn:sendTask>
    <bpmn:exclusiveGateway id="Gateway_1" name="Aprovado?"><bpmn:incoming>Flow_4</bpmn:incoming><bpmn:outgoing>Flow_5</bpmn:outgoing></bpmn:exclusiveGateway>
    <bpmn:endEvent id="End_1"><bpmn:incoming>Flow_5</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="Start_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_1" targetRef="Manual_1" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Manual_1" targetRef="Send_1" />
    <bpmn:sequenceFlow id="Flow_4" sourceRef="Send_1" targetRef="Gateway_1" />
    <bpmn:sequenceFlow id="Flow_5" name="Sim" sourceRef="Gateway_1" targetRef="End_1" />
  </bpmn:process>
</bpmn:definitions>`

describe('bpm-modeler: parse, diff and snippet', () => {
  it('extracts only the relevant elements and resolves the upstream userTask', async () => {
    const parsed = await diagram().parse(XML)

    expect(parsed.elements.map((e) => e.id)).toEqual([
      'Task_1',
      'Send_1',
      'Gateway_1',
    ])
    // The manualTask is documentation: it stays out, but the BFS crosses it.
    expect(diagram().upstreamUserTask(parsed, 'Send_1')).toBe('Task_1')
    expect(diagram().upstreamUserTask(parsed, 'Gateway_1')).toBe('Task_1')
    expect(diagram().upstreamUserTask(parsed, 'Task_1')).toBeNull()

    const gateway = parsed.elements.find((e) => e.id === 'Gateway_1')
    expect(gateway?.outgoing[0]).toEqual({
      flowName: 'Sim',
      targetId: 'End_1',
      targetName: '',
    })
  })

  it('classifies new, mapped, changed and vanished', async () => {
    const { elements } = await diagram().parse(XML)
    const stored = [
      { bpmnId: 'Task_1', type: 'userTask', name: 'Abrir solicitação' },
      { bpmnId: 'Send_1', type: 'sendTask', name: 'Nome antigo' },
      { bpmnId: 'Ghost_1', type: 'serviceTask', name: 'Sumiu' },
    ]

    const { rows, unmapped } = diagram().diff(elements, stored, () => null)

    const stateOf = (id: string): string | undefined =>
      rows.find((row) => row.bpmnId === id)?.state
    expect(stateOf('Task_1')).toBe('mapped')
    expect(stateOf('Send_1')).toBe('changed')
    expect(stateOf('Gateway_1')).toBe('new')
    expect(stateOf('Ghost_1')).toBe('missing')
    expect(unmapped.map((u) => u.bpmnId)).toEqual(['Gateway_1'])
  })

  it('inserts, replaces and removes the block without touching the rest of the method', () => {
    const manual = "(async () => {\n  console.log('meu');\n})();"

    const once = codegen().upsertSnippet(
      manual,
      'Send_1',
      'await notify.send({});',
    )
    expect(once).toContain("console.log('meu')")
    expect(once).toContain('// @bpmn:Send_1 start')
    expect(once.trim().endsWith('})();')).toBe(true)

    const twice = codegen().upsertSnippet(once, 'Send_1', 'await email.send();')
    expect(twice.match(/@bpmn:Send_1 start/g)).toHaveLength(1)
    expect(twice).toContain('await email.send();')
    expect(twice).not.toContain('await notify.send({});')

    const gone = codegen().removeSnippet(twice, 'Send_1')
    expect(gone).not.toContain('@bpmn:Send_1')
    expect(gone).toContain("console.log('meu')")

    // Removing the only block returns the method to empty, without an orphan skeleton.
    const only = codegen().upsertSnippet('', 'Y', '// y')
    expect(codegen().removeSnippet(only, 'Y')).toBe('')

    // An empty method gets the IIFE skeleton.
    expect(codegen().upsertSnippet('', 'X', '// x')).toMatch(
      /^\(async \(\) => \{\n {2}\/\/ @bpmn:X start/,
    )
  })

  it('compiles the decision table into if/else if and marks what it does not understand', async () => {
    const { code, skipped } = await codegen().compileDmn(DMN, 'Desconto')

    expect(code).toContain("i0: field.get('tipo-de-cliente')")
    // `field.get()` returns text for INTEGER/DECIMAL: the numeric comparison
    // coerces, otherwise `=== 1000` and `includes` never matched.
    expect(code).toContain("if (_in.i0 === 'vip' && Number(_in.i1) > 1000) {")
    expect(code).toContain("field.set('desconto', 20);")
    expect(code).toContain("else if (['vip', 'ouro'].includes(_in.i0)) {")
    expect(code).toContain('false /* TODO: [1..5] */')
    expect(skipped).toEqual(['regra 3, Tipo de cliente: [1..5]'])
  })

  /**
   * Element name, label and cell text come from the XML the user
   * draws, and the snippet goes to the table's `beforeSave`/`afterSave`. A
   * line terminator or a `*\/` in the name closed the comment and the rest
   * ran as code on the server.
   */
  describe('diagram text does not become code', () => {
    const PAYLOADS = [
      'Etapa\nglobalThis.pwned = 1;\n//',
      'Etapa\rglobalThis.pwned = 1;\r//',
      'Etapa\u2028globalThis.pwned = 1;\u2028//',
      'Etapa */ globalThis.pwned = 1; /*',
    ]

    async function run(snippet: string): Promise<unknown> {
      const sandbox: Record<string, unknown> = {
        field: { get: () => 'x', set: () => undefined },
        email: { send: async () => undefined },
        notify: { send: async () => undefined },
        users: { emails: async () => [] },
        context: { userId: 'u' },
      }
      await runInNewContext(`(async () => {\n${snippet}\n})()`, sandbox)
      return sandbox.pwned
    }

    it.each(PAYLOADS)(
      'service, gateway and rule snippets: %j',
      async (name) => {
        const snippets = [
          codegen().serviceSnippet('email', name, 'titulo'),
          codegen().serviceSnippet('notify', name, 'titulo'),
          codegen().serviceSnippet('custom', name, 'titulo'),
          codegen().businessRuleSnippet(name),
          codegen().gatewaySnippet({
            id: 'Gateway_1',
            type: 'exclusiveGateway',
            name,
            incoming: [],
            outgoing: [{ flowName: name, targetId: 'T', targetName: name }],
          }),
        ]

        for (const snippet of snippets)
          expect(await run(snippet)).toBeUndefined()
      },
    )

    it.each(PAYLOADS)('DMN compilado: %j', async (name) => {
      const xmlText = name
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/\n/g, '&#10;')
        .replace(/\r/g, '&#13;')
      const xml = DMN.replace('label="Tipo de cliente"', `label="${xmlText}"`)
      const { code } = await codegen().compileDmn(xml, name)

      expect(await run(code)).toBeUndefined()
    })
  })
})
