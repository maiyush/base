import { z, identifier, objectId, ValidatorRules } from '../../../validator.js'

/** What the user does in the table of a userTask. */
export const BPM_ACTIONS = ['both', 'add', 'edit'] as const

/** What a service task generates in the method. */
export const BPM_SERVICE_KINDS = ['email', 'notify', 'custom'] as const

/** The columns the list sorts by (`?order-<column>=asc|desc`). */
export const BPM_PROCESS_SORT_COLUMNS = ['title', 'created-at'] as const

/** XML ceiling: a large diagram has tens of KB; 2 MB is abuse. */
const XML_MAX_LENGTH = 2 * 1024 * 1024

/** The schema pieces of the bpm-modeler extension: Zod factories its validators share. */
export class BpmModelerSchemas {
  static readonly bpmProcessList = () => {
    return {
      ...ValidatorRules.paginationFields(),
      search: ValidatorRules.search(),
      trashed: ValidatorRules.boolFlag(),
      ...ValidatorRules.sortFields(BPM_PROCESS_SORT_COLUMNS),
    }
  }

  static readonly bpmProcessId = () => {
    return { ...identifier() }
  }

  static readonly bpmProcessBody = () => {
    return {
      title: z.string().trim().min(1).max(255),
      xml: z.string().trim().min(1).max(XML_MAX_LENGTH),
    }
  }

  /**
   * A row of the mapping screen, as it comes back on "Salvar". A function, and not a
   * constant: a reused node would leak `.optional()` between validators.
   */
  static readonly applyRow = () => {
    return z.object({
      bpmnId: z.string().trim().min(1).max(255),
      enabled: z.boolean().optional(),
      config: z
        .object({
          tableId: objectId().optional(),
          action: z.enum(BPM_ACTIONS).optional(),
          kind: z.enum(BPM_SERVICE_KINDS).optional(),
          formSchema: z.unknown().optional(),
          dmnXml: z.string().max(XML_MAX_LENGTH).optional(),
        })
        .optional(),
      /** Swaps the `bpmnId` of a record whose element vanished from the XML. */
      remapTo: z.string().trim().min(1).max(255).optional(),
      /** Deletes the record (and its code block). */
      remove: z.boolean().optional(),
    })
  }

  static readonly bpmApply = () => {
    return {
      rows: z.array(BpmModelerSchemas.applyRow()).max(500),
    }
  }
}

export type BpmProcessListPayload = z.infer<typeof BpmProcessListValidator>
export type BpmProcessBodyPayload = z.infer<typeof BpmProcessCreateValidator>

/** The AI response: the same rows as `apply`, without form or DMN. */
export const BpmSuggestionParseValidator = z.object({
  rows: z.array(BpmModelerSchemas.applyRow()),
})

type BpmApplyPayload = z.infer<typeof BpmProcessApplyValidator>['body']
export type BpmApplyRow = BpmApplyPayload['rows'][number]
export type BpmSuggestion = z.infer<typeof BpmSuggestionParseValidator>

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const BpmProcessAnalyzeValidator = z.object(
  BpmModelerSchemas.bpmProcessId(),
)

export const BpmProcessApplyValidator = z.object({
  params: z.object(BpmModelerSchemas.bpmProcessId()),
  body: z.object(BpmModelerSchemas.bpmApply()),
})

export const BpmProcessCreateValidator = z.object(
  BpmModelerSchemas.bpmProcessBody(),
)

export const BpmProcessListValidator = z.object(
  BpmModelerSchemas.bpmProcessList(),
)

export const BpmProcessRemoveValidator = z.object(
  BpmModelerSchemas.bpmProcessId(),
)

export const BpmProcessRestoreValidator = z.object(
  BpmModelerSchemas.bpmProcessId(),
)

export const BpmProcessShowValidator = z.object(
  BpmModelerSchemas.bpmProcessId(),
)

export const BpmProcessSuggestValidator = z.object(
  BpmModelerSchemas.bpmProcessId(),
)

export const BpmProcessTrashValidator = z.object(
  BpmModelerSchemas.bpmProcessId(),
)

export const BpmProcessUpdateValidator = z.object({
  params: z.object(BpmModelerSchemas.bpmProcessId()),
  body: z.object(BpmModelerSchemas.bpmProcessBody()),
})
