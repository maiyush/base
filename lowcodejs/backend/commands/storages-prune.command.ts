/**
 * `storages:prune`: cleans abandoned uploads (`backend.md` §5.4).
 *
 * The record is born `PENDING` in `POST /files` and only `complete` promotes it.
 * Whoever closes the tab in the middle leaves the record and, on S3, an open multipart that
 * the bucket charges for until someone aborts it. This command walks the installation and
 * each environment (the bucket comes from each one's Setting), aborts at the target the
 * `PENDING` older than the deadline and deletes the record. It also deletes the
 * object of a file a row purge left without a row, when no row cites it any more.
 *
 *   --dry-run               only counts, does not abort nor delete
 *   --older-than-hours=N    minimum age of the pending one (default 24)
 *
 *   Production (orchestrator cron, `docs/ENV.md`):
 *     node commands/storages-prune.command.js [--dry-run]
 *   Dev: pnpm storages:prune [--dry-run]
 */
import 'reflect-metadata'

import { getInstanceByToken } from 'fastify-decorators'

import { DiRegistry } from '#core/di-registry'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { Database } from '#repositories/shared/database'
import WorkspaceMongoRepository from '#repositories/workspace/workspace.mongo.repository'
import type { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import type { StoragePruneReport } from '#services/storage-prune/storage-prune.service'
import StoragePruneService from '#services/storage-prune/storage-prune.service'

const DEFAULT_OLDER_THAN_HOURS = 24

class StoragesPruneCommand {
  static options(argv: ReadonlyArray<string>): {
    dryRun: boolean
    olderThanHours: number
  } {
    const dryRun = argv.includes('--dry-run')
    const flag = argv.find((arg) => arg.startsWith('--older-than-hours='))
    let olderThanHours = DEFAULT_OLDER_THAN_HOURS
    if (flag) olderThanHours = Number(flag.split('=')[1])
    // Less than one hour would reach an ongoing upload.
    if (!Number.isFinite(olderThanHours) || olderThanHours < 1) {
      throw new Error('--older-than-hours precisa ser um numero >= 1')
    }
    return { dryRun, olderThanHours }
  }

  static add(
    total: StoragePruneReport,
    part: StoragePruneReport,
  ): StoragePruneReport {
    return {
      found: total.found + part.found,
      pruned: total.pruned + part.pruned,
      failed: total.failed + part.failed,
    }
  }

  /** Abandoned uploads, then the files a row purge left without their row. */
  static async sweep(
    prune: StoragePruneService,
    options: { dryRun: boolean; olderThanHours: number },
  ): Promise<StoragePruneReport> {
    const pending = await prune.prune(options)
    const orphans = await prune.pruneOrphans(options)
    return StoragesPruneCommand.add(pending, orphans)
  }

  static async run(argv: ReadonlyArray<string>): Promise<StoragePruneReport> {
    const options = StoragesPruneCommand.options(argv)

    await Database.openStandaloneClientFromEnv()
    await DiRegistry.registerDependencies()

    try {
      const prune = getInstanceByToken<StoragePruneService>(StoragePruneService)
      const workspaces = getInstanceByToken<WorkspaceRepository>(
        WorkspaceMongoRepository,
      )

      let total = await TenantScope.runInInstallationScope(() =>
        StoragesPruneCommand.sweep(prune, options),
      )
      const active = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        workspaces.listActive(),
      )
      for (const workspace of active) {
        const report = await TenantScope.runWithWorkspaceScope(
          workspace.plane(),
          () => StoragesPruneCommand.sweep(prune, options),
        )
        total = StoragesPruneCommand.add(total, report)
      }

      let outcome = `${total.pruned} apagado(s)`
      if (options.dryRun) outcome = 'dry-run, nada apagado'
      logger.info(
        `[storages:prune] ${total.found} pendente(s) ou orfao(s) com mais de ${options.olderThanHours}h; ` +
          `${outcome}; ${total.failed} com falha no destino`,
      )
      return total
    } finally {
      await Database.closeStandaloneClient()
    }
  }
}

try {
  const report = await StoragesPruneCommand.run(process.argv.slice(2))
  // A failure at the target exits with an error code: the orchestrator cron warns.
  if (report.failed > 0) process.exitCode = 1
} catch (error) {
  logger.error({ err: error }, '[storages:prune] falhou:')
  process.exit(1)
}
