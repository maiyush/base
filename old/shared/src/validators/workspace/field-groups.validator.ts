import { fieldCreateBody, fieldUpdateBody } from './fields.validator.js'
import { z, slugParams } from '../../validator.js'

/**
 * Entry of the `field/group` slice. Single source: the generator derives from here the route's JSON
 * Schema, reading the controller's `validate()`.
 *
 * The field configuration blocks come from the Field entity's `_shared.validator.ts`:
 * a group field is a field, with the same form.
 */

/** The schema pieces of workspace/field-groups: Zod factories its validators share. */
export class WorkspaceFieldGroupsSchemas {
  /** `:slug` + `:groupSlug`: points to the group inside the table. */
  static readonly groupParams = () => {
    return {
      ...slugParams(),
      groupSlug: z.string().trim().max(255),
    }
  }

  /** `:slug` + `:groupSlug` + `:fieldId`: points to a field of the group. */
  static readonly groupFieldParams = () => {
    return {
      ...WorkspaceFieldGroupsSchemas.groupParams(),
      fieldId: z.string().trim().max(255),
    }
  }
}

export type WorkspaceFieldGroupListPayload = z.infer<
  typeof WorkspaceFieldGroupListValidator
>
export type WorkspaceFieldGroupShowPayload = z.infer<
  typeof WorkspaceFieldGroupShowValidator
>
export type WorkspaceFieldGroupArchivePayload = z.infer<
  typeof WorkspaceFieldGroupShowValidator
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceFieldGroupCreateValidator = z.object({
  params: z.object(WorkspaceFieldGroupsSchemas.groupParams()),
  body: z.object(fieldCreateBody()),
})

export const WorkspaceFieldGroupListValidator = z.object(
  WorkspaceFieldGroupsSchemas.groupParams(),
)

export const WorkspaceFieldGroupUnarchiveValidator = z.object(
  WorkspaceFieldGroupsSchemas.groupFieldParams(),
)

export const WorkspaceFieldGroupArchiveValidator = z.object(
  WorkspaceFieldGroupsSchemas.groupFieldParams(),
)

export const WorkspaceFieldGroupShowValidator = z.object(
  WorkspaceFieldGroupsSchemas.groupFieldParams(),
)

export const WorkspaceFieldGroupUpdateValidator = z.object({
  params: z.object(WorkspaceFieldGroupsSchemas.groupFieldParams()),
  body: z.object(fieldUpdateBody()),
})
