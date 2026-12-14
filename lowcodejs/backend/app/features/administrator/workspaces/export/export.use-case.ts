import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  workspaceNotFoundException,
  workspacePackageException,
} from '#features/administrator/workspaces/_shared.workspace-refusal'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'
import {
  type WorkspaceExportType,
  type WorkspacePackage,
} from '#services/workspace-clone/workspace-clone.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

type Payload = Readonly<Merge<WithActor, { _id: string; rows?: boolean }>>

/**
 * File envelope. The environment identity travels **beside** the tables
 * package, and not inside: whoever imports chooses a new name and identifier, and
 * those fields only serve as a suggestion on the screen.
 */
type WorkspaceExportPackage = {
  workspace: { name: string; slug: string; description: string | null }
  exportType: WorkspaceExportType
  exportedAt: string
  package: WorkspacePackage | null
}

type Response = Either<HTTPException, WorkspaceExportPackage>

@Service()
export default class AdministratorWorkspaceExportUseCase {
  constructor(
    private readonly clone: WorkspaceCloneService,
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const workspace = await this.workspaceLookup.findActiveById(payload._id)

      if (!workspace) return left(workspaceNotFoundException(t))

      let exportType: WorkspaceExportType = 'structure'
      if (payload.rows === true) exportType = 'full'

      const exported = await this.clone.exportPlane({
        plane: {
          _id: workspace._id,
          dataDatabase: workspace.dataDatabase,
          storagePrefix: workspace.storagePrefix,
        },
        owner: payload.actor,
        exportType,
      })
      if (exported.isLeft())
        return left(workspacePackageException(exported.value))

      // `package: null` is an environment without any table. It is worth exporting it
      // anyway: the file keeps describing the environment, and importing it creates the
      // empty environment, which is a legitimate result, not an error.
      return right({
        workspace: {
          name: workspace.name,
          slug: workspace.slug,
          description: workspace.description,
        },
        exportType,
        exportedAt: this.date.now().toISOString(),
        package: exported.value,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)

      logger.error({ err: error }, '[administrator/workspaces > export][error]')
      return left(
        HTTPException.InternalServerError(
          t('workspace.export_error'),
          'ADMINISTRATOR_WORKSPACE_EXPORT_ERROR',
        ),
      )
    }
  }
}
