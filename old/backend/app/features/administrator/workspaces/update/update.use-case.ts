import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Workspace,
  Merge,
  AdministratorWorkspaceUpdatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { workspaceNotFoundException } from '#features/administrator/workspaces/_shared.workspace-refusal'
import { WorkspacePresenter } from '#features/administrator/workspaces/workspaces.presenter'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<
  Readonly<Merge<AdministratorWorkspaceUpdatePayload, { _id: string }>>,
  WithLocale
>

type Response = Either<HTTPException, Workspace>

@Service()
export default class AdministratorWorkspaceUpdateUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const { _id, ...patch } = payload

      const workspace = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaces.findActiveById(_id),
      )

      if (!workspace) {
        return left(workspaceNotFoundException(t))
      }

      // `slug`, `dataDatabase` and `storagePrefix` are not in the patch by
      // construction (`Workspace.edit`).
      workspace.edit(patch)
      const written = await this.workspaces.save(workspace)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!written) return left(workspaceNotFoundException(t))

      const updated = await this.workspaces.detail(written.id)
      if (!updated) return left(workspaceNotFoundException(t))

      return right(WorkspacePresenter.show(updated))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/workspaces > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('workspace.update_error'),
          'ADMINISTRATOR_WORKSPACE_UPDATE_ERROR',
        ),
      )
    }
  }
}
