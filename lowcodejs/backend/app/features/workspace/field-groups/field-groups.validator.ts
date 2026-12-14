import type {
  Merge,
  WorkspaceFieldGroupCreateValidator,
  WorkspaceFieldGroupUpdateValidator,
} from '@lowcodejs/shared'

import type { z, FieldPayloadOverrides, OverriddenKeys } from '#core/validator'

/** The same as the regular field, plus the group that contains it. */
type GroupFieldPayloadOverrides = Merge<
  FieldPayloadOverrides,
  { groupSlug: string }
>

export type WorkspaceFieldGroupCreatePayload = Merge<
  Omit<
    z.infer<typeof WorkspaceFieldGroupCreateValidator>['body'],
    OverriddenKeys
  >,
  GroupFieldPayloadOverrides
>

export type WorkspaceFieldGroupUpdatePayload = Merge<
  Omit<
    z.infer<typeof WorkspaceFieldGroupUpdateValidator>['body'],
    OverriddenKeys
  >,
  Merge<GroupFieldPayloadOverrides, { fieldId: string }>
>
