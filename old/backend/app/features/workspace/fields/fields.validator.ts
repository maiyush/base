import type {
  WorkspaceFieldCreateValidator,
  WorkspaceFieldUpdateValidator,
  Merge,
  WorkspaceFieldAddDropdownOptionValidator,
  WorkspaceFieldShowValidator,
} from '@lowcodejs/shared'

import type {
  z,
  WithActor,
  FieldPayloadOverrides,
  OverriddenKeys,
} from '#core/validator'

// ── Create and update ───────────────────────────────────────────────────

export type WorkspaceFieldCreatePayload = Merge<
  Omit<z.infer<typeof WorkspaceFieldCreateValidator>['body'], OverriddenKeys>,
  FieldPayloadOverrides
>

// slug is optional: non-native fields may edit the field's "url"/technical key
// (honoured in the use-case). Native fields do not send slug (a fixed camelCase
// slug) and the use-case ignores them.

export type WorkspaceFieldUpdatePayload = Merge<
  Omit<z.infer<typeof WorkspaceFieldUpdateValidator>['body'], OverriddenKeys>,
  Merge<FieldPayloadOverrides, { _id: string }>
>

export type WorkspaceFieldAddDropdownOptionPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceFieldShowValidator>,
    z.infer<typeof WorkspaceFieldAddDropdownOptionValidator>['body']
  >,
  WithActor
>
