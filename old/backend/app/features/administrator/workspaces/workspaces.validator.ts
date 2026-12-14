import type {
  AdministratorWorkspaceImportValidator,
  Merge,
} from '@lowcodejs/shared'

import type { z } from '#core/validator'
import type { WorkspacePackageInput } from '#services/workspace-clone/workspace-clone.service'

/**
 * The `package` arrives as a loose object, so Zod's `Infer` delivers it
 * shapeless. Here it becomes declared JSON: whoever checks version and format is
 * `import-table`, to which the use-case passes the whole package.
 */
export type AdministratorWorkspaceImportPayload = Merge<
  z.infer<typeof AdministratorWorkspaceImportValidator>,
  { package?: WorkspacePackageInput | null }
>
