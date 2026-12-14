import type {
  Merge,
  AdministratorUserGroupExportCsvValidator,
  AdministratorUserGroupPaginateValidator,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

export type AdministratorUserGroupPaginatePayload = Merge<
  z.infer<typeof AdministratorUserGroupPaginateValidator>,
  WithActor
>

export type AdministratorUserGroupExportCsvPayload = Merge<
  z.infer<typeof AdministratorUserGroupExportCsvValidator>,
  WithActor
>
