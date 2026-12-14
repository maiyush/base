import type { FieldGroupItem } from '../../dynamic/field.js'
import type { Merge } from '../../merge.js'
import { z, objectId, slugParams, ValidatorRules } from '../../validator.js'

/**
 * Input of the `row/group` slice. Single source: the generator derives from here the JSON
 * Schema of the route, reading the controller `validate()`.
 */

/** The schema pieces of workspace/row-groups: Zod factories its validators share. */
export class WorkspaceRowGroupsSchemas {
  /**
   * `:slug` + `:rowId` + `:groupSlug`: points to the group inside a row.
   *
   * `rowId` is the row's `_id` (ObjectId in both drivers, like the `:_id` of the row
   * routes): a malformed id is 400 here, and not a cast error in `findOne` (F2-14).
   */
  static readonly groupRowParams = () => {
    return {
      ...slugParams(),
      rowId: objectId(),
      groupSlug: z.string().trim().max(255),
    }
  }

  /** Plus `:itemId`: points to an item of the group. */
  static readonly groupRowItemParams = () => {
    return {
      ...WorkspaceRowGroupsSchemas.groupRowParams(),
      itemId: z.string().trim().max(255),
    }
  }

  // ── Listagem ──────────────────────────────────────────────────────────
  static readonly groupRowPaginatedQuery = () => {
    // Os filtros dinamicos chegam com o slug do campo como chave (`looseObject`).
    return z.looseObject({
      ...ValidatorRules.paginationFields(),
      search: ValidatorRules.search(),
    })
  }
}

export type WorkspaceRowGroupListPayload = z.infer<
  typeof WorkspaceRowGroupExportCsvValidator
>
export type WorkspaceRowGroupExportCsvPayload = z.infer<
  typeof WorkspaceRowGroupExportCsvValidator
>
export type WorkspaceRowGroupShowPayload = z.infer<
  typeof WorkspaceRowGroupShowValidator
>
export type WorkspaceRowGroupDeletePayload = z.infer<
  typeof WorkspaceRowGroupShowValidator
>

export type WorkspaceRowGroupPaginatePayload = Merge<
  z.infer<typeof WorkspaceRowGroupExportCsvValidator>,
  z.infer<typeof WorkspaceRowGroupPaginateValidator>['query']
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceRowGroupAutoSaveValidator = z.object({
  params: z.object(WorkspaceRowGroupsSchemas.groupRowParams()),
  query: z.object(ValidatorRules.autoSaveQuery()),
  body: ValidatorRules.rowBody<FieldGroupItem>(),
})

export const WorkspaceRowGroupCreateValidator = z.object({
  params: z.object(WorkspaceRowGroupsSchemas.groupRowParams()),
  body: ValidatorRules.rowBody<FieldGroupItem>(),
})

export const WorkspaceRowGroupDeleteValidator = z.object(
  WorkspaceRowGroupsSchemas.groupRowItemParams(),
)

export const WorkspaceRowGroupExportCsvValidator = z.object(
  WorkspaceRowGroupsSchemas.groupRowParams(),
)

export const WorkspaceRowGroupListValidator = z.object(
  WorkspaceRowGroupsSchemas.groupRowParams(),
)

export const WorkspaceRowGroupPaginateValidator = z.object({
  params: z.object(WorkspaceRowGroupsSchemas.groupRowParams()),
  query: WorkspaceRowGroupsSchemas.groupRowPaginatedQuery(),
})

export const WorkspaceRowGroupShowValidator = z.object(
  WorkspaceRowGroupsSchemas.groupRowItemParams(),
)

export const WorkspaceRowGroupUpdateValidator = z.object({
  params: z.object(WorkspaceRowGroupsSchemas.groupRowItemParams()),
  body: ValidatorRules.rowBody<FieldGroupItem>(),
})
