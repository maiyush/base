/**
 * `bpmn-moddle` publishes the meta-model types in `bpmn-moddle/types`
 * (`BpmnDefinitions`, `BpmnProcess`, ...) but the `.` entry comes out without any type.
 * This is the slice of the class the BPM Modeler parser uses.
 */
declare module 'bpmn-moddle' {
  import type { BpmnDefinitions } from 'bpmn-moddle/types'
  import type { ModdleElement } from 'moddle'

  export type ParseResult = {
    rootElement: ModdleElement<BpmnDefinitions>
    warnings: Array<Error>
  }

  export class BpmnModdle {
    constructor(packages?: Record<string, unknown>, options?: object)
    fromXML(xml: string): Promise<ParseResult>
  }
}
