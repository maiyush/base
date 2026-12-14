import {
  RELATIONSHIP_SIDE,
  RELATIONSHIP_ON_DELETE,
} from '../../enums/relationship.js'
import type { Merge } from '../../merge.js'
import type { JsonObject } from '../../records/common.js'
import {
  objectOf,
  partialFields,
  objectId,
  slugParams,
  ValidatorRules,
  z,
} from '../../validator.js'

/**
 * Entry of the `relationships` slice. Single source: the generator derives from here the
 * route's JSON Schema, reading the controller's `validate()`.
 *
 * The per-operation validators were, mostly, aliases of a block of this
 * slice (`RelationshipIdParamsValidator` showed up under 5 different names).
 */

/** The schema pieces of workspace/relationships: Zod factories its validators share. */
export class WorkspaceRelationshipsSchemas {
  /** One side of the relationship: table + RELATIONSHIP field + controls. */
  private static readonly relationshipEndpoint = () => {
    return z.object({
      table: z.object({
        _id: objectId(),
        slug: z.string().trim().min(1).max(255),
      }),
      field: z.object({
        _id: objectId(),
        slug: z.string().trim().min(1).max(255),
      }),
      visible: z.boolean(),
      label: z.string().trim().max(255),
    })
  }

  /** From which side of the definition the operation starts. */
  private static readonly relationshipSide = () => {
    return z.enum(RELATIONSHIP_SIDE)
  }

  private static readonly relationshipOnDelete = () => {
    return z.enum(RELATIONSHIP_ON_DELETE)
  }

  /** `:slug` + `:id` of the relationship definition. */
  static readonly relationshipIdParams = () => {
    return { ...slugParams(), id: objectId() }
  }

  /** The definition fields; creation and edit derive from here. */
  private static readonly relationshipFields = () => {
    return {
      name: z.string().trim().min(1).max(255),
      source: WorkspaceRelationshipsSchemas.relationshipEndpoint(),
      target: WorkspaceRelationshipsSchemas.relationshipEndpoint(),
      onDelete: WorkspaceRelationshipsSchemas.relationshipOnDelete(),
    }
  }

  /** On creation, all required except the name. */
  static readonly relationshipCreateBody = () => {
    const { name, ...required } =
      WorkspaceRelationshipsSchemas.relationshipFields()
    return { ...required, name: name.optional() }
  }

  static readonly relationshipUpdateBody = () => {
    return ValidatorRules.atLeastOneField(
      z.object(
        partialFields(WorkspaceRelationshipsSchemas.relationshipFields()),
      ),
    )
  }

  // ── Links ─────────────────────────────────────────────────────────────
  static readonly relationshipLinkBody = () => {
    return {
      // The side from which the action starts: the route `:slug` is this table.
      side: WorkspaceRelationshipsSchemas.relationshipSide(),
      // The fixed record of this side.
      recordId: objectId(),
      // The record of the other side to link.
      otherId: objectId(),
      metadata: objectOf<JsonObject>().nullable().optional(),
    }
  }

  static readonly relationshipUnlinkParams = () => {
    return {
      ...WorkspaceRelationshipsSchemas.relationshipIdParams(),
      linkId: objectId(),
    }
  }

  static readonly relationshipListBySideQuery = () => {
    return {
      side: WorkspaceRelationshipsSchemas.relationshipSide(),
      recordId: objectId(),
      page: ValidatorRules.page(),
      perPage: ValidatorRules.perPage().default(10),
    }
  }

  static readonly relationshipReorderBody = () => {
    return {
      items: z
        .array(
          z.object({
            linkId: objectId(),
            order: z.number().int().min(0),
          }),
        )
        .min(1),
    }
  }
}

// ── Create and update ───────────────────────────────────────────────────

export type WorkspaceRelationshipCreatePayload = Merge<
  z.infer<typeof WorkspaceRelationshipCreateValidator>['params'],
  z.infer<typeof WorkspaceRelationshipCreateValidator>['body']
>

export type WorkspaceRelationshipUpdatePayload = Merge<
  z.infer<typeof WorkspaceRelationshipDeleteValidator>,
  z.infer<typeof WorkspaceRelationshipUpdateValidator>['body']
>

export type WorkspaceRelationshipDeletePayload = z.infer<
  typeof WorkspaceRelationshipDeleteValidator
>

export type WorkspaceRelationshipLinkRequestPayload = Merge<
  z.infer<typeof WorkspaceRelationshipDeleteValidator>,
  z.infer<typeof WorkspaceRelationshipLinkValidator>['body']
>

export type WorkspaceRelationshipUnlinkPayload = z.infer<
  typeof WorkspaceRelationshipUnlinkValidator
>

export type WorkspaceRelationshipListBySidePayload = Merge<
  z.infer<typeof WorkspaceRelationshipDeleteValidator>,
  z.infer<typeof WorkspaceRelationshipListBySideValidator>['query']
>

export type WorkspaceRelationshipReorderPayload = Merge<
  z.infer<typeof WorkspaceRelationshipDeleteValidator>,
  z.infer<typeof WorkspaceRelationshipReorderValidator>['body']
>

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const WorkspaceRelationshipCreateValidator = z.object({
  params: z.object(slugParams()),
  body: z.object(WorkspaceRelationshipsSchemas.relationshipCreateBody()),
})

export const WorkspaceRelationshipDeleteValidator = z.object(
  WorkspaceRelationshipsSchemas.relationshipIdParams(),
)

export const WorkspaceRelationshipLinkValidator = z.object({
  params: z.object(WorkspaceRelationshipsSchemas.relationshipIdParams()),
  body: z.object(WorkspaceRelationshipsSchemas.relationshipLinkBody()),
})

export const WorkspaceRelationshipListBySideValidator = z.object({
  params: z.object(WorkspaceRelationshipsSchemas.relationshipIdParams()),
  query: z.object(WorkspaceRelationshipsSchemas.relationshipListBySideQuery()),
})

export const WorkspaceRelationshipReorderValidator = z.object({
  params: z.object(WorkspaceRelationshipsSchemas.relationshipIdParams()),
  body: z.object(WorkspaceRelationshipsSchemas.relationshipReorderBody()),
})

export const WorkspaceRelationshipUnlinkValidator = z.object(
  WorkspaceRelationshipsSchemas.relationshipUnlinkParams(),
)

export const WorkspaceRelationshipUpdateValidator = z.object({
  params: z.object(WorkspaceRelationshipsSchemas.relationshipIdParams()),
  body: WorkspaceRelationshipsSchemas.relationshipUpdateBody(),
})
