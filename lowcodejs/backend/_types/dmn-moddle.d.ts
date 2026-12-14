/**
 * `dmn-moddle` comes out without types. This is the slice of the DMN 1.3 meta-model the
 * BPM Modeler decision table compiler reads.
 */
declare module 'dmn-moddle' {
  export type DmnElement = {
    $type: string
    id?: string
    name?: string
    label?: string
    text?: string
    hitPolicy?: string
    inputExpression?: DmnElement
    input?: Array<DmnElement>
    output?: Array<DmnElement>
    rule?: Array<DmnElement>
    inputEntry?: Array<DmnElement>
    outputEntry?: Array<DmnElement>
    decisionLogic?: DmnElement
    drgElement?: Array<DmnElement>
    $instanceOf(type: string): boolean
  }

  export type ParseResult = {
    rootElement: DmnElement
    warnings: Array<Error>
  }

  export class DmnModdle {
    constructor(packages?: Record<string, unknown>, options?: object)
    fromXML(xml: string): Promise<ParseResult>
  }
}
