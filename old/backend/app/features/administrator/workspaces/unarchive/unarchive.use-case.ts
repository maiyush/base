import { left, right } from '@lowcodejs/shared'
import type { Either, Workspace, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { workspaceRestoreException } from '#features/administrator/workspaces/_shared.workspace-refusal'
import { WorkspacePresenter } from '#features/administrator/workspaces/workspaces.presenter'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<Readonly<{ _id: string }>, WithLocale>

type Response = Either<HTTPException, Workspace>

@Service()
export default class AdministratorWorkspaceUnarchiveUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Brings an archived workspace back, with the memberships its archive carried.
   *
   * Compensation (decision #69, Mongo without a transaction): the memberships
   * come back first and the workspace, the root, last. A failure in the
   * cascade leaves the workspace in the trash with its `trashedAt`, and a second
   * call finds it there and finishes; the other order left the workspace live
   * and empty, and the retry answered 409 without the memberships.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // The live one too: restoring it is a 409 of state, said by the entity,
      // not the 404 of a missing workspace (`backend.md` §7).
      const workspace = await TenantScope.runUnfilteredAcrossWorkspaces(
        async () =>
          (await this.workspaces.findTrashedById(payload._id)) ??
          (await this.workspaces.findActiveById(payload._id)),
      )

      const notFound = HTTPException.NotFound(
        t('workspace.archived_not_found'),
        'WORKSPACE_NOT_FOUND',
      )
      if (!workspace) return left(notFound)

      // Before untrashing: the archive instant is what separates the
      // memberships it carried from the ones already removed.
      const archivedAt = workspace.archivedSince()
      const restoredFromTrash = workspace.restoreFromTrash()
      if (restoredFromTrash.isLeft())
        return left(workspaceRestoreException(t, restoredFromTrash.value))

      // With Postgres a `Left` rolls back the writes already done; the
      // document that vanished mid-way answers the same 404 as the read.
      return await this.transaction.run<HTTPException, Workspace>(async () => {
        // The delete archived the memberships in cascade; without bringing
        // them back the workspace would return with nobody inside, the owner
        // included.
        //
        // Out of every plane, like the read above and like the delete: the
        // cascade has to reach the memberships of the restored workspace, and
        // the request is in another plane -- restoring workspace B from A is
        // the normal case. `WorkspaceMember` is `scoped: false` today, but it
        // is the only model of this operation that does not carry it yet: the
        // day it does, the workspace would come back empty, with no error.
        //
        // Only the memberships the archive carried: whoever was removed
        // before stays removed -- restoring is not inviting again.
        await TenantScope.runUnfilteredAcrossWorkspaces(() =>
          this.members.restoreArchivedOf(payload._id, archivedAt),
        )

        const restored = await this.workspaces.save(workspace)
        if (!restored) return left(notFound)

        const detail = await this.workspaces.detail(restored.id)
        if (!detail) return left(notFound)
        return right(WorkspacePresenter.show(detail))
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/workspaces > unarchive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('workspace.restore_error'),
          'ADMINISTRATOR_WORKSPACE_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
