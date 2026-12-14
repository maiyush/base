import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithLocale } from '#core/validator'
import type { Workspace } from '#domain/workspace/workspace.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  workspaceArchiveException,
  workspaceNotFoundException,
} from '#features/administrator/workspaces/_shared.workspace-refusal'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorWorkspaceArchiveUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly date: DateContract,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Sends the workspace to the trash with its memberships.
   *
   * Compensation (decision #69, Mongo without a transaction): archives the
   * workspace, then the memberships; a `left` or a throw after the
   * workspace's save brings back the memberships archived at that instant and
   * takes the workspace out of the trash (`undo`). Not the root-last order:
   * a retry would archive the rest at another instant, and the restore, which
   * goes by the instant of the workspace, would leave the first ones behind.
   */
  async execute(
    payload: Merge<Readonly<{ _id: string }>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    // The workspace as archived, set right before its save, for the undo.
    let archivedWorkspace: Workspace | null = null
    try {
      // The archived one too: archiving twice is a 409 of state, said by the
      // entity, not the 404 of a missing workspace (`backend.md` §7).
      const workspace =
        (await this.workspaces.findActiveById(payload._id)) ??
        (await this.workspaces.findTrashedById(payload._id))

      if (!workspace) return left(workspaceNotFoundException(t))

      // Soft delete, like the rest of the system. The dynamic collections and the
      // environment files are **not** deleted on purpose: they are the customer's
      // data, and permanent deletion needs to be a separate and explicit decision,
      // with a backup. That is why the `slug` stays taken; see the
      // conflict message in `create.use-case.ts`.
      // The same instant on the environment and on the memberships: it is by it that the
      // restore tells who was archived along from who had already been
      // removed before.
      const archivedAt = this.date.now()
      // The default workspace is the converted installation and where the
      // sign-in lands (`Workspace.archive`).
      const archived = workspace.archive(archivedAt)
      if (archived.isLeft())
        return left(workspaceArchiveException(t, archived.value))

      // The document that vanished mid-way answers the same 404 as the read.
      const result = await this.transaction.run<HTTPException, null>(
        async () => {
          archivedWorkspace = archived.value
          if (!(await this.workspaces.save(archived.value)))
            return left(workspaceNotFoundException(t))

          // The cascade runs **outside every plane**, like the `findOne` above: it
          // needs to reach the memberships of the environment being
          // deleted, and the request may be in another plane — deleting
          // environment B from A is the normal case.
          //
          // `WorkspaceMember` is `scoped: false` today, so the explicit filter
          // is enough. It is the only model of this operation that does not carry it yet, and on the day
          // it does the cascade would become a **silent** no-op: the environment
          // vanished from the list and everyone stayed a member of it.
          //
          // If the cascade fails, `undo` takes the environment out of the trash —
          // without that it vanished from the list with everyone still a member.
          await TenantScope.runUnfilteredAcrossWorkspaces(() =>
            this.members.archiveAllOf(payload._id, archivedAt),
          )

          return right(null)
        },
      )
      if (result.isLeft()) await this.undo(archivedWorkspace)
      return result
    } catch (error) {
      await this.undo(archivedWorkspace)
      return this.failed(t, error)
    }
  }

  /**
   * Undoes an archive that failed after the workspace's save: the memberships
   * archived at its instant come back, then the workspace. Best effort: a
   * failure here is logged, and the answer stays the one of the original
   * failure.
   */
  private async undo(workspace: Workspace | null): Promise<void> {
    if (!workspace) return
    try {
      const archivedAt = workspace.archivedSince()
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.members.restoreArchivedOf(workspace.id, archivedAt),
      )
      const restored = workspace.restoreFromTrash()
      if (restored.isRight()) await this.workspaces.save(restored.value)
    } catch (error) {
      logger.error(
        { err: error },
        '[administrator/workspaces > archive][undo] incompleto',
      )
    }
  }

  /** The action's `catch`: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    const known = ErrorTranslation.systemException(t, error)
    if (known) return left(known)
    logger.error({ err: error }, '[administrator/workspaces > archive][error]')
    return left(
      HTTPException.InternalServerError(
        t('workspace.delete_error'),
        'ADMINISTRATOR_WORKSPACE_ARCHIVE_ERROR',
      ),
    )
  }
}
