/* `reflect-metadata` must be the FIRST import of the process: the
   `fastify-decorators` decorators read `design:paramtypes` while the module is
   evaluated, and any import before it would evaluate a decorator without the
   polyfill in place. `import-x/order` does not move an import without a
   binding, so it stays here. */
import 'reflect-metadata'

import type { JWTPayload, Merge } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import WorkspaceTableImportRunUseCase from '#features/workspace/table-imports/run/run.use-case'
import StorageMongoRepository from '#repositories/storage/storage.mongo.repository'
import type { StorageRepository } from '#repositories/storage/storage.repository'
import type { ChatSocketContract } from '#services/chat-socket/chat-socket.contract'
import ChatSocketService from '#services/chat-socket/chat-socket.service'
import type { CsvImportSocketContract } from '#services/csv-import-socket/csv-import-socket.contract'
import CsvImportSocketService from '#services/csv-import-socket/csv-import-socket.service'
import type { CsvImportWorkerContract } from '#services/csv-import-worker/csv-import-worker.contract'
import CsvImportWorkerService from '#services/csv-import-worker/csv-import-worker.service'
import type { ExtensionRuntimeContract } from '#services/extension-runtime/extension-runtime.contract'
import ExtensionRuntimeService from '#services/extension-runtime/extension-runtime.service'
import type { FileBatchSocketContract } from '#services/file-batch-socket/file-batch-socket.contract'
import FileBatchSocketService from '#services/file-batch-socket/file-batch-socket.service'
import type { FileBatchWorkerContract } from '#services/file-batch-worker/file-batch-worker.contract'
import FileBatchWorkerService from '#services/file-batch-worker/file-batch-worker.service'
import type { FileImportSocketContract } from '#services/file-import-socket/file-import-socket.contract'
import FileImportSocketService from '#services/file-import-socket/file-import-socket.service'
import type { FileImportWorkerContract } from '#services/file-import-worker/file-import-worker.contract'
import FileImportWorkerService from '#services/file-import-worker/file-import-worker.service'
import type { MailWorkerContract } from '#services/mail-worker/mail-worker.contract'
import MailWorkerService from '#services/mail-worker/mail-worker.service'
import type { NotificationSocketContract } from '#services/notification-socket/notification-socket.contract'
import NotificationSocketService from '#services/notification-socket/notification-socket.service'
import type { RedisContract } from '#services/redis/redis.contract'
import RedisService from '#services/redis/redis.service'
import type { VmRunnerContract } from '#services/script-execution/internal/vm-runner/vm-runner.contract'
import IsolatedVmRunnerService from '#services/script-execution/internal/vm-runner/vm-runner.service'
import type { StorageMigrationSocketContract } from '#services/storage-migration-socket/storage-migration-socket.contract'
import StorageMigrationSocketService from '#services/storage-migration-socket/storage-migration-socket.service'
import type { StorageMigrationWorkerContract } from '#services/storage-migration-worker/storage-migration-worker.contract'
import StorageMigrationWorkerService from '#services/storage-migration-worker/storage-migration-worker.service'
import type { StorageOptimizationWorkerContract } from '#services/storage-optimization-worker/storage-optimization-worker.contract'
import StorageOptimizationWorkerService from '#services/storage-optimization-worker/storage-optimization-worker.service'
import { Env } from '#start/env'
import { kernel } from '#start/kernel'

/** The process lifecycle: boot of HTTP, sockets and workers, the orphan sweep and the ordered shutdown. */
class ServerProcess {
  // The Setting -> process.env sync was removed: `process.env` is global to the
  // process and cannot represent N workspaces with different storage, SMTP and
  // AI. Each consumer reads the Setting of the current environment, through
  // `SettingContract`.
  private static readonly sweepStaleMigrations = async (): Promise<void> => {
    // Crash recovery: whatever was left 'in_progress' with no active job does not
    // come back on its own, so the boot marks it as 'failed' so it can be retried.
    //
    // Sweeps the whole installation on purpose; the sweep belongs to the process,
    // not to one workspace. `Storage` is scoped, so without waiving the scope this throws.
    const storages = getInstanceByToken<StorageRepository>(
      StorageMongoRepository,
    )
    const swept = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      storages.failInterruptedMigrations(),
    )
    if (swept > 0) {
      logger.info(
        `[StorageMigration] Sweep boot: ${swept} arquivo(s) órfão(s) em 'in_progress' marcados como 'failed'.`,
      )
    }
  }

  static readonly shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return
    shuttingDown = true
    logger.info(`[Processo] ${signal} recebido, desligando...`)

    const deadline = setTimeout(() => {
      logger.error('[Processo] Desligamento passou do prazo; saindo a forca.')
      process.exit(1)
    }, SHUTDOWN_TIMEOUT_MS)
    deadline.unref()

    try {
      // Workers first: they stop taking jobs and finish what is in progress.
      const workers = await Promise.allSettled([
        ...running.workers.map(async (worker) => worker.stop()),
        getInstanceByToken<ExtensionRuntimeContract>(
          ExtensionRuntimeService,
        ).stopAll(),
      ])
      for (const result of workers) {
        if (result.status === 'rejected') {
          logger.error(
            { err: result.reason },
            '[Processo] Worker falhou ao parar:',
          )
        }
      }

      running.io?.close()

      // Fastify `close`: stops accepting connections, waits for in-flight requests,
      // and only then runs the `onClose` hooks (Mongo, Postgres).
      // Doc: fastify.dev Reference/Server (close).
      await kernel.close()

      // Requests are drained: nothing is left to wait on the sandbox process.
      await getInstanceByToken<VmRunnerContract>(IsolatedVmRunnerService).stop()

      await getInstanceByToken<RedisContract>(RedisService).close()

      logger.info('[Processo] Desligado.')
      process.exit(0)
    } catch (error) {
      logger.error({ err: error }, '[Processo] Erro no desligamento:')
      process.exit(1)
    }
  }

  static readonly start = async (): Promise<void> => {
    try {
      await kernel.ready()

      await kernel.listen({ port: Env.PORT, host: '0.0.0.0' })
      logger.info(`HTTP Server running on http://localhost:${Env.PORT}`)

      const httpServer = kernel.server
      // Verifies the RS256 signature + expiry. `decode` only deserializes and
      // would accept a forged token; the namespaces trust the `sub` returned here.
      const jwtDecode = (token: string): JWTPayload | null => {
        try {
          return kernel.jwt.verify<JWTPayload>(token)
        } catch {
          return null
        }
      }

      // Realtime is Socket.IO bound to `kernel.server`, not a `websocket:
      // true` route: `@fastify/websocket` was removed because its `upgrade`
      // listener competed with engine.io for `/socket.io/`.
      const io = getInstanceByToken<ChatSocketContract>(ChatSocketService).init(
        httpServer,
        jwtDecode,
      )
      running.io = io
      logger.info('Socket.IO chat initialized')

      // Socket namespace and queue worker, in this order. Socket before the
      // worker that uses it: the worker's `deps()`/`namespaceOrThrow()` resolves
      // the namespace per call, but a namespace only exists after `init`. The
      // orphan-migration sweep runs between the sockets and the first worker.
      type BootSocket = {
        init(server: typeof io, decode: typeof jwtDecode): unknown
      }
      type BootWorker = Merge<Stoppable, { start(): void }>
      type BootStep =
        | { label: string; socket: () => BootSocket }
        | { label: string; worker: () => BootWorker }
      const runSteps = (steps: ReadonlyArray<BootStep>): void => {
        for (const step of steps) {
          if ('socket' in step) {
            step.socket().init(io, jwtDecode)
            logger.info(`Socket.IO ${step.label} namespace initialized`)
            continue
          }
          const worker = step.worker()
          worker.start()
          running.workers.push(worker)
          logger.info(`${step.label} worker started`)
        }
      }

      runSteps([
        {
          label: 'storage-migration',
          socket: (): BootSocket =>
            getInstanceByToken<StorageMigrationSocketContract>(
              StorageMigrationSocketService,
            ),
        },
        {
          label: 'notifications',
          socket: (): BootSocket =>
            getInstanceByToken<NotificationSocketContract>(
              NotificationSocketService,
            ),
        },
      ])

      await ServerProcess.sweepStaleMigrations()

      runSteps([
        {
          label: 'Storage migration',
          worker: (): BootWorker =>
            getInstanceByToken<StorageMigrationWorkerContract>(
              StorageMigrationWorkerService,
            ),
        },
        {
          label: 'Storage optimization',
          worker: (): BootWorker =>
            getInstanceByToken<StorageOptimizationWorkerContract>(
              StorageOptimizationWorkerService,
            ),
        },
        {
          label: 'Email',
          worker: (): BootWorker =>
            getInstanceByToken<MailWorkerContract>(MailWorkerService),
        },
        {
          label: 'csv-import',
          socket: (): BootSocket =>
            getInstanceByToken<CsvImportSocketContract>(CsvImportSocketService),
        },
        {
          label: 'CSV import',
          worker: (): BootWorker =>
            getInstanceByToken<CsvImportWorkerContract>(CsvImportWorkerService),
        },
        {
          label: 'table-file-import',
          socket: (): BootSocket =>
            getInstanceByToken<FileImportSocketContract>(
              FileImportSocketService,
            ),
        },
        {
          label: 'Table file import',
          worker: (): BootWorker => {
            // The job runs the import use-case: the worker (a service) does not
            // import a feature, so the composition root hands it over.
            const worker = getInstanceByToken<FileImportWorkerContract>(
              FileImportWorkerService,
            )
            const run = getInstanceByToken<WorkspaceTableImportRunUseCase>(
              WorkspaceTableImportRunUseCase,
            )
            return {
              start: (): void => {
                worker.start((input) => run.execute(input))
              },
              stop: (): Promise<void> => worker.stop(),
            }
          },
        },
        {
          label: 'row-file-batch',
          socket: (): BootSocket =>
            getInstanceByToken<FileBatchSocketContract>(FileBatchSocketService),
        },
        {
          label: 'Row file batch',
          worker: (): BootWorker =>
            getInstanceByToken<FileBatchWorkerContract>(FileBatchWorkerService),
        },
      ])

      // What the extensions scheduled in their own `boot.ts` for when the server
      // is up: socket namespace, queue worker. Before, each one was a block
      // named by hand in this file, and so no extension could be removed
      // without editing the core.
      const started = await getInstanceByToken<ExtensionRuntimeContract>(
        ExtensionRuntimeService,
      ).startAll({ io, jwtDecode })
      logger.info(`[Extensions] ${started} passo(s) de runtime iniciado(s)`)
    } catch (err) {
      logger.error({ err }, 'Error starting server:')
      process.exit(1)
    }
  }
}

// An uncaught exception does **not** bring the process down, and the choice is
// deliberate: here the process is PID 1 of the container, so dying means
// restarting the whole container — migrations run again, workers and every
// open socket drop, and in-flight requests are lost. A faulty HTTP response
// does not justify that price. What is lost is "fail fast": in exchange, the
// defect lands in the log with the stack and the route that caused it.
process.on('uncaughtException', (error) => {
  logger.error({ err: error }, '[Processo] Excecao nao tratada:')
})

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, '[Processo] Promise rejeitada sem tratamento:')
})

/**
 * What must stop on shutdown, filled in as things start. Without it the
 * SIGTERM from `docker stop` killed the process with a queue job half done,
 * in-flight requests cut off and the Redis and Mongo connections open until
 * the SIGKILL at the end of the grace period.
 */
type Stoppable = { stop(): Promise<void> }
const running: { workers: Stoppable[]; io: { close(): unknown } | null } = {
  workers: [],
  io: null,
}

/** Shutdown ceiling: below the 30 s Docker gives before the SIGKILL. */
const SHUTDOWN_TIMEOUT_MS = 25_000

let shuttingDown = false

process.on('SIGTERM', () => {
  void ServerProcess.shutdown('SIGTERM')
})
process.on('SIGINT', () => {
  void ServerProcess.shutdown('SIGINT')
})

// The Mongo connection is the first kernel plugin (`start/kernel.ts`), and it
// opens inside `kernel.ready()`; a failure there falls into the `catch` of `start()`.
await ServerProcess.start()
