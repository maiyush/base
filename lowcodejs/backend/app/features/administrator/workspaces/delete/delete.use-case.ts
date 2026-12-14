import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  workspaceNotFoundException,
  workspacePurgeException,
} from '#features/administrator/workspaces/_shared.workspace-refusal'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspacePurgeService from '#services/workspace-purge/workspace-purge.service'
import { Env } from '#start/env'

type Payload = Merge<Readonly<{ _id: string }>, WithLocale>

type Response = Either<HTTPException, null>

/**
 * **Permanent** deletion of an environment that is already in the trash. The
 * teardown and its order live in `WorkspacePurgeService`; if something fails
 * halfway, the environment stays in the trash and a new call finishes it.
 */
@Service()
export default class AdministratorWorkspaceDeleteUseCase {
  constructor(
    private readonly purge: WorkspacePurgeService,
    private readonly workspaces: WorkspaceRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const workspace = await this.workspaces.findById(payload._id)

      if (!workspace) return left(workspaceNotFoundException(t))

      // Two steps on purpose (the trash is the point of regret), and never the
      // default: it uses the installation's database and storage
      // (`Workspace.ensurePurgeable`).
      const purgeable = workspace.ensurePurgeable(Env.DB_DATA_DATABASE)
      if (purgeable.isLeft())
        return left(workspacePurgeException(t, purgeable.value))

      await this.purge.purge(workspace.plane())

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/workspaces > delete][error]')
      return left(
        HTTPException.InternalServerError(
          t('workspace.permanent_delete_error'),
          'ADMINISTRATOR_WORKSPACE_DELETE_ERROR',
        ),
      )
    }
  }
}
