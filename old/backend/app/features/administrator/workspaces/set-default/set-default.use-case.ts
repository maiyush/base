import { left, right } from '@lowcodejs/shared'
import type { Either, Workspace, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithLocale } from '#core/validator'
import type { Workspace as WorkspaceEntity } from '#domain/workspace/workspace.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { workspaceNotFoundException } from '#features/administrator/workspaces/_shared.workspace-refusal'
import { WorkspacePresenter } from '#features/administrator/workspaces/workspaces.presenter'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<Readonly<{ _id: string }>, WithLocale>

type Response = Either<HTTPException, Workspace>

/** What the write touched, for the undo: each workspace right before its save. */
type SetDefaultTrail = {
  previous: WorkspaceEntity | null
  target: WorkspaceEntity | null
}

@Service()
export default class AdministratorWorkspaceSetDefaultUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Moves the default mark from the previous workspace to the target.
   *
   * Compensation (decision #69, Mongo without a transaction): unmarks the
   * previous default, then marks the target; a `left` or a throw after the
   * first save takes the mark off the target, when it was written, and gives
   * it back to the previous one (`undo`), so the installation never ends up
   * without a default.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    const trail: SetDefaultTrail = { previous: null, target: null }
    try {
      const target = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaces.findActiveById(payload._id),
      )

      if (!target) return left(workspaceNotFoundException(t))

      if (target.isDefault) {
        const current = await this.workspaces.detail(target.id)
        if (!current) return left(workspaceNotFoundException(t))
        return right(WorkspacePresenter.show(current))
      }

      const previous = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaces.findDefault(),
      )

      // Order forced by the partial unique index: with two `isDefault: true`
      // Mongo refuses the write. If the second fails, `undo` gives the
      // default back to the previous one.
      // The document that vanished mid-way answers the same 404 as the read.
      const result = await this.transaction.run<HTTPException, Workspace>(
        async () => {
          if (previous) {
            previous.unmarkDefault()
            trail.previous = previous
            if (!(await this.workspaces.save(previous)))
              return left(workspaceNotFoundException(t))
          }

          target.markDefault()
          trail.target = target
          const written = await this.workspaces.save(target)
          if (!written) return left(workspaceNotFoundException(t))

          const detail = await this.workspaces.detail(written.id)
          if (!detail) return left(workspaceNotFoundException(t))
          return right(WorkspacePresenter.show(detail))
        },
      )
      if (result.isLeft()) await this.undo(trail)
      return result
    } catch (error) {
      await this.undo(trail)
      return this.failed(t, error)
    }
  }

  /**
   * Undoes a change of default that failed after the first save: the target
   * loses the mark before the previous one gets it back (the unique index
   * refuses two). Best effort: a failure here is logged, and the answer stays
   * the one of the original failure.
   */
  private async undo(trail: SetDefaultTrail): Promise<void> {
    try {
      if (trail.target) {
        trail.target.unmarkDefault()
        await this.workspaces.save(trail.target)
      }
      if (trail.previous) {
        trail.previous.markDefault()
        await this.workspaces.save(trail.previous)
      }
    } catch (error) {
      logger.error(
        { err: error },
        '[administrator/workspaces > set-default][undo] incompleto',
      )
    }
  }

  /** The action's `catch`: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    const known = ErrorTranslation.systemException(t, error)
    if (known) return left(known)
    logger.error(
      { err: error },
      '[administrator/workspaces > set-default][error]',
    )
    return left(
      HTTPException.InternalServerError(
        t('workspace.set_default_error'),
        'ADMINISTRATOR_WORKSPACE_SET_DEFAULT_ERROR',
      ),
    )
  }
}
