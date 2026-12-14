import type {
  Merge,
  WorkspaceTableImportAnalyzeValidator,
  WorkspaceTableImportErrorsCsvValidator,
  WorkspaceTableImportPreviewColumnValidator,
} from '@lowcodejs/shared'

import type { WithActor, z } from '#core/validator'

/** The actor import session: only its owner reads it. */
export type WorkspaceTableImportErrorsCsvPayload = Merge<
  z.infer<typeof WorkspaceTableImportErrorsCsvValidator>,
  WithActor
>

export type WorkspaceTableImportAnalyzePayload = Merge<
  WorkspaceTableImportErrorsCsvPayload,
  z.infer<typeof WorkspaceTableImportAnalyzeValidator>['body']
>

export type WorkspaceTableImportPreviewColumnPayload = Merge<
  Merge<
    z.infer<typeof WorkspaceTableImportPreviewColumnValidator>['params'],
    z.infer<typeof WorkspaceTableImportPreviewColumnValidator>['body']
  >,
  WithActor
>
