import type {
  Base,
  UserRef,
  Merge,
  BPM_ACTIONS,
  BPM_SERVICE_KINDS,
} from '@lowcodejs/shared'
/** The BPMN types the mapping sees; the rest of the diagram is documentation. */
export const BPM_ELEMENT_TYPES = [
  'userTask',
  'serviceTask',
  'sendTask',
  'businessRuleTask',
  'exclusiveGateway',
] as const

export type BpmElementType = (typeof BPM_ELEMENT_TYPES)[number]

/** Which table hook receives the code generated for the element. */
export const BPM_METHOD_KEYS = ['beforeSave', 'afterSave'] as const

/**
 * BPM process: the diagram XML and, embedded, the elements the mapping
 * already bound to a table or a method. A process has dozens of elements,
 * not thousands — that is why `elements[]` lives in the document, and not in a
 * collection of its own. Scoped by environment like the other extension models.
 *
 * This is the shape the domain reads it in: ids as strings, normalized elements.
 */
export type BpmProcess = Merge<
  Base,
  {
    title: string
    xml: string
    owner: string
    elements: BpmElement[]
  }
>

export type BpmMethodKey = (typeof BPM_METHOD_KEYS)[number]
export type BpmAction = (typeof BPM_ACTIONS)[number]
export type BpmServiceKind = (typeof BPM_SERVICE_KINDS)[number]

/**
 * The element as the domain reads it: every field present, ids as strings. The
 * stored document leaves `config` optional and `tableId` as ObjectId, and each
 * read would become a `?.` with a narrow; normalizing once at the edge is
 * cheaper (the Mongo repository). The collection cast converts the string back
 * to ObjectId on write.
 */
export type BpmElement = {
  bpmnId: string
  type: BpmElementType
  name: string
  enabled: boolean
  config: {
    tableId: string | null
    tableSlug: string | null
    action: BpmAction | null
    formSchema: unknown
    kind: BpmServiceKind | null
    sourceBpmnId: string | null
    dmnXml: string | null
  }
  methodKey: BpmMethodKey | null
  mappedAt: Date | null
}

/** The published shape: `owner` already populated with what the grid shows. */
export type PublishedBpmProcess = Merge<
  Omit<BpmProcess, 'owner'>,
  { owner: UserRef | string }
>
