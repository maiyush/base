import { left, right } from '@lowcodejs/shared'
import type { Either, Workspace, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  workspaceImportSlugException,
  workspacePackageException,
} from '#features/administrator/workspaces/_shared.workspace-refusal'
import { WorkspacePresenter } from '#features/administrator/workspaces/workspaces.presenter'
import type { AdministratorWorkspaceImportPayload } from '#features/administrator/workspaces/workspaces.validator'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import WorkspaceService from '#services/workspace/workspace.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'

type Payload = Readonly<Merge<AdministratorWorkspaceImportPayload, WithActor>>

type Response = Either<
  HTTPException,
  Merge<
    Workspace,
    { imported: { tables: number; fields: number; menus: number } }
  >
>

@Service()
export default class AdministratorWorkspaceImportUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly clone: WorkspaceCloneService,
    private readonly workspaces: WorkspaceRepository,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The same rule as creation, and for the same reason: the slug derives the
      // database name and the files prefix, and an archived environment keeps
      // taking both.
      const existing = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaces.findBySlug(payload.slug),
      )

      if (existing) {
        return left(workspaceImportSlugException(t, existing.slugConflict()))
      }

      // The package is checked before the provision: refused afterwards, the environment
      // already existed empty and the slug stayed burned (an archived or
      // existing environment cannot be reused).
      if (payload.package) {
        const invalid = await this.clone.inspectPackage(
          payload.package,
          payload.actor.locale,
        )
        if (invalid) return left(workspacePackageException(invalid))
      }

      const workspace = await this.workspace.provision({
        name: payload.name,
        slug: payload.slug,
        description: payload.description ?? null,
        owner: payload.actor.id,
      })
      // The environment's space in the data tables database: Mongo creates it on the
      // first write, Postgres requires the schema first. It stays here, and not
      // in `provision`, because the Workspace service enters the graph of the
      // scripts sandbox and would close a cycle with the ModelBuilder.
      await this.tableLifecycle.ensureDatabase(workspace.dataDatabase)

      // An empty package is an environment without tables: the environment is born, it just does not receive
      // content. Failing here would force the operator to clean a
      // half-created environment by hand.
      if (!payload.package) {
        return right({
          ...workspace,
          imported: { tables: 0, fields: 0, menus: 0 },
        })
      }

      const imported = await this.clone.importIntoPlane({
        plane: {
          _id: workspace._id,
          dataDatabase: workspace.dataDatabase,
          storagePrefix: workspace.storagePrefix,
        },
        pkg: payload.package,
        owner: payload.actor,
      })
      if (imported.isLeft())
        return left(workspacePackageException(imported.value))

      return right({
        ...WorkspacePresenter.show(workspace),
        imported: imported.value,
      })
    } catch (error) {
      // An invalid package goes up as `import-table` typed it (incompatible
      // version, unknown format): turning it into a 500 would hide from the operator
      // exactly what they can fix.
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)

      logger.error({ err: error }, '[administrator/workspaces > import][error]')
      return left(
        HTTPException.InternalServerError(
          t('workspace.import_error'),
          'ADMINISTRATOR_WORKSPACE_IMPORT_ERROR',
        ),
      )
    }
  }
}
