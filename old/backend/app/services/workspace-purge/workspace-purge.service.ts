import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WorkspaceScopeInput } from '#core/tenant-scope'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { StorageContract } from '#services/storage/storage.contract'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'

/**
 * Removes an environment and everything it holds. Two callers: the permanent
 * deletion of a trashed environment and the compensation of a create that
 * failed after provisioning (`backend.md` §4.2): the environment spans the
 * system database, the data database and the storage, which no transaction
 * covers, so a half-built one is undone by this same teardown.
 *
 * Order: storage binaries -> tables data database -> scoped documents ->
 * settings and memberships -> the environment itself. The environment goes last
 * for the operation to be **rerunnable**: if something fails halfway, a new call
 * finishes what was left.
 */
@Service()
export default class WorkspacePurgeService {
  constructor(
    private readonly storage: StorageContract,
    private readonly tableLifecycle: TableLifecycleService,
    private readonly storages: StorageRepository,
    private readonly settings: SettingRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  async purge(plane: WorkspaceScopeInput): Promise<void> {
    const id = plane._id

    // The stores, outside every plane and with the explicit filter: the environment
    // may be in the trash and the request may come from another plane.
    //
    // 1. Binaries. Through the `storage` document, and not by prefix sweep:
    // the storage contract does not list files, and the document says in which
    // driver (local/s3) each one lives.
    const files = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      this.storages.listOfWorkspace(id),
    )
    for (const file of files) {
      if (!file.filename) continue
      try {
        await this.storage
          .forDriver(file.location ?? STORAGE_LOCATION.LOCAL)
          .delete(file.filename)
      } catch (error) {
        // A binary that no longer exists does not prevent the rest.
        logger.warn(
          { err: error, filename: file.filename },
          '[workspace-purge > purge][storage] arquivo nao apagado',
        )
      }
    }

    // 2. Data tables database (Mongo or Postgres, by the driver).
    // ponytail: in Postgres the empty schema is left, which `dropAll` recreates;
    // a `dropDatabase` in the driver contract removes it if it bothers.
    // Without its own `dataDatabase` the scope would fall back to the installation database, and
    // `dropAll` would delete everyone's tables: in that case, it skips.
    if (plane.dataDatabase) {
      await TenantScope.runWithWorkspaceScope(plane, () =>
        this.tableLifecycle.dropAll(),
      )
    }

    // 3. Everything scoped to the environment, through the model registry: a new
    // scoped model goes in without anyone remembering to list it here.
    await this.workspaces.purgeScopedData(id)

    // 4. What keeps the environment without being scoped, and 5. last, the
    // environment.
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await this.settings.deleteForWorkspace(id)
      await this.members.deleteAllOf(id)
      await this.workspaces.delete(id)
    })
  }
}
