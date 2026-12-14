import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Workspace,
  Merge,
  AdministratorWorkspaceCreatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { type WorkspaceScopeInput, TenantScope } from '#core/tenant-scope'
import type { WithActor } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  workspaceCreateSlugException,
  workspacePackageException,
} from '#features/administrator/workspaces/_shared.workspace-refusal'
import { WorkspacePresenter } from '#features/administrator/workspaces/workspaces.presenter'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import WorkspaceService from '#services/workspace/workspace.service'
import WorkspaceCloneService from '#services/workspace-clone/workspace-clone.service'
import { type WorkspacePackage } from '#services/workspace-clone/workspace-clone.service'
import WorkspacePurgeService from '#services/workspace-purge/workspace-purge.service'

type Payload = Readonly<Merge<AdministratorWorkspaceCreatePayload, WithActor>>

type Response = Either<HTTPException, Workspace>

@Service()
export default class AdministratorWorkspaceCreateUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly clone: WorkspaceCloneService,
    private readonly workspaces: WorkspaceRepository,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly purge: WorkspacePurgeService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Resolves the template's source plane. `null` is the installation, and a value,
   * not absence; whoever handles "do not clone" is the caller.
   *
   * A non-existent source is a `left` instead of `null`: the two meanings of
   * `null` would collide, and asking to clone a deleted environment would end up
   * silently cloning the whole installation.
   */
  private async planeOf(
    t: Translate,
    workspaceId: string | null,
  ): Promise<Either<HTTPException, WorkspaceScopeInput | null>> {
    if (!workspaceId) return right(null)

    const source = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      this.workspaces.findActiveById(workspaceId),
    )

    if (!source) {
      return left(
        HTTPException.NotFound(
          t('workspace.clone_source_not_found'),
          'WORKSPACE_CLONE_SOURCE_NOT_FOUND',
          { cloneFrom: t('workspace.clone_source_not_found') },
        ),
      )
    }

    return right(source.plane())
  }

  /**
   * The compensation of a create that failed after the provision. A failure
   * here only goes to the log: the answer is the one of the original failure,
   * and the purge is rerunnable from the trash.
   */
  private async undo(plane: WorkspaceScopeInput): Promise<void> {
    try {
      await this.purge.purge(plane)
    } catch (error) {
      logger.error(
        { err: error, workspace: plane._id },
        '[administrator/workspaces > create][undo] ambiente nao desfeito',
      )
    }
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The slug is unique in the installation (it becomes a database name and a URL segment),
      // so the check runs outside the current environment's scope.
      const existing = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaces.findBySlug(payload.slug),
      )

      // A trashed workspace keeps holding the slug, on purpose
      // (`Workspace.slugConflict`).
      if (existing) {
        return left(workspaceCreateSlugException(t, existing.slugConflict()))
      }

      // `cloneFrom` missing = empty environment. `null` = clone the installation.
      //
      // The source is resolved **before** provisioning: an invalid source aborts
      // without leaving a half-created environment with the slug burned forever.
      //
      // The source package also comes out and is checked **before**: what the import
      // would refuse (invalid structure, duplicate slugs) left the environment
      // created, the slug taken and the screen showing an error -- the "works, but
      // shows an error" of creation with "Copia da estrutura". Same idea as
      // `workspace/import` (c9accdad).
      const clone = payload.cloneFrom !== undefined
      let pkg: WorkspacePackage | null = null
      if (clone) {
        const resolved = await this.planeOf(t, payload.cloneFrom ?? null)
        if (resolved.isLeft()) return left(resolved.value)
        // `structure`: a template is a mould, not content. Records do not go along,
        // and therefore neither do files.
        const exported = await this.clone.exportPlane({
          plane: resolved.value,
          owner: payload.actor,
          exportType: 'structure',
        })
        if (exported.isLeft())
          return left(workspacePackageException(exported.value))
        pkg = exported.value
        if (pkg) {
          const invalid = await this.clone.inspectPackage(
            pkg,
            payload.actor.locale,
          )
          if (invalid) return left(workspacePackageException(invalid))
        }
      }

      const workspace = await this.workspace.provision({
        name: payload.name,
        slug: payload.slug,
        description: payload.description ?? null,
        owner: payload.actor.id,
      })
      const plane: WorkspaceScopeInput = {
        _id: workspace._id,
        dataDatabase: workspace.dataDatabase,
        storagePrefix: workspace.storagePrefix,
      }

      // From here on the environment exists. It spans the system database, the
      // data database and the storage, which no transaction covers: whatever
      // fails below undoes it, so the slug is free again and no half-built
      // environment is left behind (`backend.md` §4.2).
      try {
        // The environment's space in the data tables database: Mongo creates it on the
        // first write, Postgres requires the schema first. It stays here, and not
        // in `provision`, because the Workspace service enters the graph of the
        // scripts sandbox and would close a cycle with the ModelBuilder.
        await this.tableLifecycle.ensureDatabase(workspace.dataDatabase)

        if (pkg) {
          const imported = await this.clone.importIntoPlane({
            plane,
            pkg,
            owner: payload.actor,
          })
          if (imported.isLeft()) {
            await this.undo(plane)
            return left(workspacePackageException(imported.value))
          }
        }
      } catch (error) {
        await this.undo(plane)
        return this.failed(t, error)
      }

      return right(WorkspacePresenter.show(workspace))
    } catch (error) {
      return this.failed(t, error)
    }
  }

  /** The `catch` of the action: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    // An already typed error (from a service, for example) goes up as it is;
    // turning it into a 500 would hide from the operator what they can fix.
    const known = ErrorTranslation.systemException(t, error)
    if (known) return left(known)
    // Two simultaneous creates of one identifier: the unique index refused the second.
    if (WriteRefusalError.isDuplicateKey(error))
      return left(
        workspaceCreateSlugException(t, { code: 'WORKSPACE_SLUG_TAKEN' }),
      )

    logger.error({ err: error }, '[administrator/workspaces > create][error]')
    return left(
      HTTPException.InternalServerError(
        t('workspace.create_error'),
        'ADMINISTRATOR_WORKSPACE_CREATE_ERROR',
      ),
    )
  }
}
