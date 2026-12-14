import type { Merge } from '@lowcodejs/shared'
import { BpmnModdle } from 'bpmn-moddle'
import type {
  BpmnCollaboration,
  BpmnDefinitions,
  BpmnFlowElement,
  BpmnFlowNode,
  BpmnProcess,
  BpmnRootElement,
  BpmnSequenceFlow,
  BpmnSubProcess,
} from 'bpmn-moddle/types'
import { Service } from 'fastify-decorators'
import type { ModdleElement } from 'moddle'

import { BPM_ELEMENT_TYPES } from './bpm-process.types'
import type { BpmElementType } from './bpm-process.types'

/** A diagram node the mapping sees, with the edges already resolved. */
export type ParsedElement = {
  id: string
  type: BpmElementType
  name: string
  /** Ids of the source nodes (through `incoming`), in XML order. */
  incoming: Array<string>
  /** Outgoing: flow name and target node, for the gateway to document the branches. */
  outgoing: Array<{ flowName: string; targetId: string; targetName: string }>
}

export type ParsedDiagram = {
  elements: Array<ParsedElement>
  /** Every flow node, relevant or not: the source table BFS crosses the others. */
  nodes: Map<string, { type: string; name: string; incoming: Array<string> }>
}

export type MappingState = 'new' | 'mapped' | 'changed' | 'missing'

/** What the diff reads from a record; the model's whole subdocument satisfies it. */
export type StoredElement = {
  bpmnId: string
  type: string
  name: string
  config?: { sourceBpmnId?: string | null } | null
}

/**
 * A row of the mapping screen: what the XML has, what the record keeps,
 * and in which state the two meet.
 */
export type MappingRow = {
  bpmnId: string
  type: string
  name: string
  state: MappingState
  /** The upstream user task, when the element generates code. */
  sourceBpmnId: string | null
  element: StoredElement | null
}

export type DiagramDiff = {
  rows: Array<MappingRow>
  /** XML elements without a record: candidates to take over a vanished record. */
  unmapped: Array<{ bpmnId: string; name: string; type: BpmElementType }>
}

/**
 * Reads the BPMN diagram and compares it with the process records. Stateless and
 * without dependencies: it is a service by the house rule ("no loose function"), and
 * because it is what a test wants to replace.
 */
@Service()
export default class BpmnDiagramService {
  /** `bpmn:UserTask` -> `userTask`. */
  private localType(element: ModdleElement<BpmnFlowElement>): string {
    const [, name = ''] = element.$type.split(':')
    return name.charAt(0).toLowerCase() + name.slice(1)
  }

  private isRelevant(type: string): type is BpmElementType {
    return BPM_ELEMENT_TYPES.some((relevant) => relevant === type)
  }

  private isFlowNode(
    element: ModdleElement<BpmnFlowElement>,
  ): element is ModdleElement<BpmnFlowNode> {
    return element.$instanceOf('bpmn:FlowNode')
  }

  private isProcess(
    element: ModdleElement<BpmnRootElement | BpmnFlowNode>,
  ): element is ModdleElement<BpmnProcess> {
    return element.$instanceOf('bpmn:Process')
  }

  private isSubProcess(
    element: ModdleElement<BpmnFlowNode>,
  ): element is ModdleElement<Merge<BpmnFlowNode, BpmnSubProcess>> {
    return element.$instanceOf('bpmn:SubProcess')
  }

  private isCollaboration(
    element: ModdleElement<BpmnRootElement>,
  ): element is ModdleElement<BpmnCollaboration> {
    return element.$instanceOf('bpmn:Collaboration')
  }

  /**
   * The document's processes: those declared directly in `rootElements` and those
   * a collaboration points to through `participants[].processRef` (the same process
   * may show up in both places; the `Set` dedupes).
   */
  private processesOf(
    definitions: ModdleElement<BpmnDefinitions>,
  ): Array<ModdleElement<BpmnProcess>> {
    const found = new Set<ModdleElement<BpmnProcess>>()

    for (const root of definitions.rootElements ?? []) {
      if (this.isProcess(root)) found.add(root)
      if (this.isCollaboration(root)) {
        for (const participant of root.participants ?? []) {
          if (participant.processRef) found.add(participant.processRef)
        }
      }
    }

    return [...found]
  }

  /** The process flow nodes, descending into the subprocesses. */
  private flowNodesOf(container: {
    flowElements?: Array<ModdleElement<BpmnFlowElement>>
  }): Array<ModdleElement<BpmnFlowNode>> {
    const nodes: Array<ModdleElement<BpmnFlowNode>> = []

    for (const element of container.flowElements ?? []) {
      if (!this.isFlowNode(element)) continue
      nodes.push(element)
      if (this.isSubProcess(element)) nodes.push(...this.flowNodesOf(element))
    }

    return nodes
  }

  private flowSource(flow: ModdleElement<BpmnSequenceFlow>): string | null {
    return flow.sourceRef?.id ?? null
  }

  /**
   * Reads the BPMN 2.0 XML and returns the elements the mapping sees, plus the
   * whole graph to find the upstream user task of each one.
   *
   * Invalid XML rejects with the `bpmn-moddle` error; the caller translates it into 422.
   */
  async parse(xml: string): Promise<ParsedDiagram> {
    const moddle = new BpmnModdle()
    const { rootElement } = await moddle.fromXML(xml)

    const nodes: ParsedDiagram['nodes'] = new Map()
    const elements: Array<ParsedElement> = []

    for (const process of this.processesOf(rootElement)) {
      for (const node of this.flowNodesOf(process)) {
        // Without an id there is no way to bind the node to a record; bpmn-js always assigns one.
        if (!node.id) continue
        const type = this.localType(node)
        const incoming: Array<string> = []
        for (const flow of node.incoming ?? []) {
          const source = this.flowSource(flow)
          if (source) incoming.push(source)
        }

        nodes.set(node.id, { type, name: node.name ?? '', incoming })

        if (!this.isRelevant(type)) continue

        const outgoing: ParsedElement['outgoing'] = []
        for (const flow of node.outgoing ?? []) {
          if (!flow.targetRef?.id) continue
          outgoing.push({
            flowName: flow.name ?? '',
            targetId: flow.targetRef.id,
            targetName: flow.targetRef.name ?? '',
          })
        }

        elements.push({
          id: node.id,
          type,
          name: node.name ?? '',
          incoming,
          outgoing,
        })
      }
    }

    return { elements, nodes }
  }

  /**
   * The closest upstream user task: it is its table that receives the
   * code of a service task or a gateway, because the sandbox only
   * sees the current table's document. BFS through `incoming`, crossing
   * events and gateways; `null` when there is no userTask before.
   */
  upstreamUserTask(diagram: ParsedDiagram, fromId: string): string | null {
    const queue: Array<string> = [
      ...(diagram.nodes.get(fromId)?.incoming ?? []),
    ]
    const seen = new Set<string>([fromId])

    while (queue.length > 0) {
      const id = queue.shift()
      if (!id || seen.has(id)) continue
      seen.add(id)

      const node = diagram.nodes.get(id)
      if (!node) continue
      if (node.type === 'userTask') return id

      queue.push(...node.incoming)
    }

    return null
  }

  /**
   * Crosses the XML elements with the records: `new` (no record),
   * `mapped` (name/type match), `changed` (name or type changed), `missing`
   * (the `bpmnId` vanished from the XML).
   */
  diff(
    parsed: Array<ParsedElement>,
    stored: Array<StoredElement>,
    sourceOf: (id: string) => string | null,
  ): DiagramDiff {
    const storedById = new Map(
      stored.map((element) => [element.bpmnId, element]),
    )
    const rows: Array<MappingRow> = []
    const unmapped: DiagramDiff['unmapped'] = []

    for (const element of parsed) {
      const record = storedById.get(element.id) ?? null
      let state: MappingState = 'new'
      if (record) state = 'mapped'
      if (
        record &&
        (record.name !== element.name || record.type !== element.type)
      ) {
        state = 'changed'
      }
      if (!record)
        unmapped.push({
          bpmnId: element.id,
          name: element.name,
          type: element.type,
        })

      rows.push({
        bpmnId: element.id,
        type: element.type,
        name: element.name,
        state,
        sourceBpmnId: sourceOf(element.id),
        element: record,
      })
    }

    const parsedIds = new Set(parsed.map((element) => element.id))
    for (const record of stored) {
      if (parsedIds.has(record.bpmnId)) continue
      rows.push({
        bpmnId: record.bpmnId,
        type: record.type,
        name: record.name,
        state: 'missing',
        sourceBpmnId: record.config?.sourceBpmnId ?? null,
        element: record,
      })
    }

    return { rows, unmapped }
  }
}
