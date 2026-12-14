import { EXTENSION_TABLE_SCOPE_MODE, right } from '@lowcodejs/shared'
import type { Either, QueryFilter, Row, RowPayload } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'

import type HTTPException from '#exceptions/http.exception'
import { AiAccessMemoryRepository } from '#repositories/ai-access/ai-access.memory.repository'
import { AiAccessRepository } from '#repositories/ai-access/ai-access.repository'
import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { ErrorLogRepository } from '#repositories/error-log/error-log.repository'
import { EvaluationMemoryRepository } from '#repositories/evaluation/evaluation.memory.repository'
import { EvaluationRepository } from '#repositories/evaluation/evaluation.repository'
import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import { LoggerRepository } from '#repositories/logger/logger.repository'
import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { NotificationMemoryRepository } from '#repositories/notification/notification.memory.repository'
import { NotificationRepository } from '#repositories/notification/notification.repository'
import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import { ReactionMemoryRepository } from '#repositories/reaction/reaction.memory.repository'
import { ReactionRepository } from '#repositories/reaction/reaction.repository'
import { RelationshipDefinitionMemoryRepository } from '#repositories/relationship-definition/relationship-definition.memory.repository'
import { RelationshipDefinitionRepository } from '#repositories/relationship-definition/relationship-definition.repository'
import { RelationshipLinkMemoryRepository } from '#repositories/relationship-link/relationship-link.memory.repository'
import { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { RowFavoriteMemoryRepository } from '#repositories/row-favorite/row-favorite.memory.repository'
import { RowFavoriteRepository } from '#repositories/row-favorite/row-favorite.repository'
import { RowFileBatchMemoryRepository } from '#repositories/row-file-batch/row-file-batch.memory.repository'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { RowFileVersionMemoryRepository } from '#repositories/row-file-version/row-file-version.memory.repository'
import { RowFileVersionRepository } from '#repositories/row-file-version/row-file-version.repository'
import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { UserMetadataGroupMemoryRepository } from '#repositories/user-metadata-group/user-metadata-group.memory.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import { ValidationTokenMemoryRepository } from '#repositories/validation-token/validation-token.memory.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { CsvImportQueueContract } from '#services/csv-import-queue/csv-import-queue.contract'
import { CsvImportQueueFake } from '#services/csv-import-queue/csv-import-queue.fake'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { FileBatchQueueContract } from '#services/file-batch-queue/file-batch-queue.contract'
import { FileBatchQueueFake } from '#services/file-batch-queue/file-batch-queue.fake'
import { FileImportQueueContract } from '#services/file-import-queue/file-import-queue.contract'
import { FileImportQueueFake } from '#services/file-import-queue/file-import-queue.fake'
import { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import { HttpOutboundFake } from '#services/http-outbound/http-outbound.fake'
import { IdentifierFake } from '#services/identifier/identifier.fake'
import IdentifierService from '#services/identifier/identifier.service'
import { JobResultContract } from '#services/job-result/job-result.contract'
import { JobResultFake } from '#services/job-result/job-result.fake'
import { LlmCompletionContract } from '#services/llm-completion/llm-completion.contract'
import { LlmCompletionFake } from '#services/llm-completion/llm-completion.fake'
import { MailContract } from '#services/mail/mail.contract'
import { MailFake } from '#services/mail/mail.fake'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { MailQueueFake } from '#services/mail-queue/mail-queue.fake'
import { McpTransportContract } from '#services/mcp-transport/mcp-transport.contract'
import { McpTransportFake } from '#services/mcp-transport/mcp-transport.fake'
import { NotificationSocketContract } from '#services/notification-socket/notification-socket.contract'
import { NotificationSocketFake } from '#services/notification-socket/notification-socket.fake'
import { PasswordContract } from '#services/password/password.contract'
import { PasswordFake } from '#services/password/password.fake'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import { RateLimitFake } from '#services/rate-limit/rate-limit.fake'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type {
  GuardAccessDecision,
  GuardBindResult,
  GuardWriteDecision,
  RowAccessGuard,
} from '#services/row-access-guard/row-access-guard.service'
import { ScriptExecutionContract } from '#services/script-execution/script-execution.contract'
import { ScriptExecutionFake } from '#services/script-execution/script-execution.fake'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import { StorageMigrationQueueContract } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { StorageMigrationQueueFake } from '#services/storage-migration-queue/storage-migration-queue.fake'
import { StorageOptimizationQueueContract } from '#services/storage-optimization-queue/storage-optimization-queue.contract'
import { StorageOptimizationQueueFake } from '#services/storage-optimization-queue/storage-optimization-queue.fake'
import { provide } from '#tests/di-fixtures'
import { ROW_GUARD_MANIFEST, seedExtension } from '#tests/extension-fixtures'

/** The instant every memory world runs at, unless the spec passes its own. */
export const WORLD_NOW = new Date('2026-01-15T12:00:00.000Z')

/**
 * Every repository in memory and every external service as its fake, bound by
 * the token production uses (`domain.md` §5.3, §10). `configureServiceTest`
 * builds the whole graph under the service with these mocks at any depth
 * (fastify-decorators, docs/Testing.md): the use-case spec runs the real
 * services over the memory repositories, and only the outside world is a fake.
 */
export class MemoryWorld {
  /**
   * The composition root of the memory world, as `di-registry` is of
   * production: each memory implementation is built once, here.
   */
  static compose<T, A extends unknown[]>(
    Implementation: new (...args: A) => T,
    ...args: A
  ): T {
    return new Implementation(...args)
  }

  readonly permissions: PermissionMemoryRepository = MemoryWorld.compose(
    PermissionMemoryRepository,
  )
  readonly aiAccesses: AiAccessMemoryRepository = MemoryWorld.compose(
    AiAccessMemoryRepository,
  )
  readonly errorLogs: ErrorLogMemoryRepository = MemoryWorld.compose(
    ErrorLogMemoryRepository,
    (): Date => this.now,
  )
  readonly evaluations: EvaluationMemoryRepository = MemoryWorld.compose(
    EvaluationMemoryRepository,
  )
  readonly extensionStates: ExtensionWorkspaceStateMemoryRepository =
    MemoryWorld.compose(ExtensionWorkspaceStateMemoryRepository)
  readonly extensions: ExtensionMemoryRepository = MemoryWorld.compose(
    ExtensionMemoryRepository,
  )
  readonly fields: FieldMemoryRepository = MemoryWorld.compose(
    FieldMemoryRepository,
  )
  readonly logs: LoggerMemoryRepository = MemoryWorld.compose(
    LoggerMemoryRepository,
    (): Date => this.now,
  )
  readonly menus: MenuMemoryRepository =
    MemoryWorld.compose(MenuMemoryRepository)
  readonly userMetadataGroups: UserMetadataGroupMemoryRepository =
    MemoryWorld.compose(UserMetadataGroupMemoryRepository)
  readonly notifications: NotificationMemoryRepository = MemoryWorld.compose(
    NotificationMemoryRepository,
  )
  readonly reactions: ReactionMemoryRepository = MemoryWorld.compose(
    ReactionMemoryRepository,
  )
  readonly definitions: RelationshipDefinitionMemoryRepository =
    MemoryWorld.compose(RelationshipDefinitionMemoryRepository)
  readonly links: RelationshipLinkMemoryRepository = MemoryWorld.compose(
    RelationshipLinkMemoryRepository,
  )
  readonly favorites: RowFavoriteMemoryRepository = MemoryWorld.compose(
    RowFavoriteMemoryRepository,
  )
  readonly fileVersions: RowFileVersionMemoryRepository = MemoryWorld.compose(
    RowFileVersionMemoryRepository,
  )
  readonly fileBatches: RowFileBatchMemoryRepository = MemoryWorld.compose(
    RowFileBatchMemoryRepository,
  )
  readonly rows: RowMemoryRepository
  readonly settings: SettingMemoryRepository = MemoryWorld.compose(
    SettingMemoryRepository,
  )
  readonly storages: StorageMemoryRepository
  readonly tableImports: TableImportMemoryRepository = MemoryWorld.compose(
    TableImportMemoryRepository,
  )
  readonly tables: TableMemoryRepository
  readonly userGroups: UserGroupMemoryRepository = MemoryWorld.compose(
    UserGroupMemoryRepository,
    this.permissions,
  )
  readonly users: UserMemoryRepository =
    MemoryWorld.compose(UserMemoryRepository)
  readonly validationTokens: ValidationTokenMemoryRepository
  readonly workspaceMembers: WorkspaceMemberMemoryRepository =
    MemoryWorld.compose(WorkspaceMemberMemoryRepository)
  readonly workspaces: WorkspaceMemoryRepository = MemoryWorld.compose(
    WorkspaceMemoryRepository,
  )
  readonly csvImportQueue: CsvImportQueueFake = new CsvImportQueueFake()
  readonly fileBatchQueue: FileBatchQueueFake = new FileBatchQueueFake()
  readonly fileImportQueue: FileImportQueueFake = new FileImportQueueFake()
  readonly outbound: HttpOutboundFake = new HttpOutboundFake()
  readonly identifier: IdentifierFake = new IdentifierFake()
  readonly jobResults: JobResultFake = new JobResultFake()
  readonly llm: LlmCompletionFake = new LlmCompletionFake()
  readonly mailQueue: MailQueueFake = new MailQueueFake()
  readonly mail: MailFake = new MailFake()
  readonly mcpTransport: McpTransportFake = new McpTransportFake()
  readonly notificationSocket: NotificationSocketFake =
    new NotificationSocketFake()
  readonly password: PasswordFake = new PasswordFake()
  readonly rateLimit: RateLimitFake = new RateLimitFake()
  readonly scripts: ScriptExecutionFake = new ScriptExecutionFake()
  readonly storageMigrationQueue: StorageMigrationQueueFake =
    new StorageMigrationQueueFake()
  readonly optimizationQueue: StorageOptimizationQueueFake =
    new StorageOptimizationQueueFake()
  readonly storage: StorageFake = new StorageFake()
  readonly date: DateFake

  readonly now: Date

  /**
   * `rows`, `tables` and `storages` let a spec put its own memory repository
   * (one that refuses a write or fails a read).
   */
  constructor(
    options: {
      readonly now?: Date
      readonly rows?: RowMemoryRepository
      readonly tables?: TableMemoryRepository
      readonly storages?: StorageMemoryRepository
    } = {},
  ) {
    this.now = options.now ?? WORLD_NOW
    this.date = new DateFake(this.now)
    this.rows =
      options.rows ?? MemoryWorld.compose(RowMemoryRepository, this.now)
    this.tables = options.tables ?? MemoryWorld.compose(TableMemoryRepository)
    this.storages =
      options.storages ?? MemoryWorld.compose(StorageMemoryRepository)
    this.validationTokens = MemoryWorld.compose(
      ValidationTokenMemoryRepository,
      this.now,
    )
  }

  /** The bindings, then `extra` (a later mock wins, `MocksManager`). */
  mocks(extra: ReadonlyArray<ServiceMock> = []): ServiceMock[] {
    return [
      ...this.bindings(),
      // One guard per world: the plugins `restrictRows` registers live in it.
      provide(RowAccessGuardService, this.rowAccessGuard()),
      ...extra,
    ]
  }

  private guardInstance: RowAccessGuardService | null = null

  /** The real row guard over this world, built once (it holds the plugins). */
  rowAccessGuard(): RowAccessGuardService {
    if (!this.guardInstance)
      this.guardInstance = configureServiceTest({
        service: RowAccessGuardService,
        mocks: this.bindings(),
      })
    return this.guardInstance
  }

  private restrictionsInstance: RowRestrictions | null = null

  /**
   * A row guard plugin decided by row id, active on every table of this world
   * (an enabled catalog entry bound to all tables, and the guard registered
   * on the real `RowAccessGuardService`). The spec fills what it returns:
   * `hidden` rows answer as missing, `denied` refuse the write with the reason.
   */
  restrictRows(): RowRestrictions {
    if (this.restrictionsInstance) return this.restrictionsInstance
    const restrictions = new RowRestrictions()
    seedExtension(this.extensions, {
      ...ROW_GUARD_MANIFEST,
      pkg: 'core',
      extensionId: RowRestrictions.EXTENSION_ID,
      enabled: true,
      tableScope: { mode: EXTENSION_TABLE_SCOPE_MODE.ALL, tableIds: [] },
    })
    this.rowAccessGuard().register(restrictions.guard())
    this.restrictionsInstance = restrictions
    return restrictions
  }

  private bindings(): ServiceMock[] {
    return [
      provide(AiAccessRepository, this.aiAccesses),
      provide(ErrorLogRepository, this.errorLogs),
      provide(EvaluationRepository, this.evaluations),
      provide(ExtensionWorkspaceStateRepository, this.extensionStates),
      provide(ExtensionRepository, this.extensions),
      provide(FieldRepository, this.fields),
      provide(LoggerRepository, this.logs),
      provide(MenuRepository, this.menus),
      provide(NotificationRepository, this.notifications),
      provide(PermissionRepository, this.permissions),
      provide(ReactionRepository, this.reactions),
      provide(RelationshipDefinitionRepository, this.definitions),
      provide(RelationshipLinkRepository, this.links),
      provide(RowFavoriteRepository, this.favorites),
      provide(RowFileBatchRepository, this.fileBatches),
      provide(RowFileVersionRepository, this.fileVersions),
      provide(RowRepository, this.rows),
      provide(SettingRepository, this.settings),
      provide(StorageRepository, this.storages),
      provide(TableImportRepository, this.tableImports),
      provide(TableRepository, this.tables),
      provide(UserGroupRepository, this.userGroups),
      provide(UserMetadataGroupRepository, this.userMetadataGroups),
      provide(UserRepository, this.users),
      provide(ValidationTokenRepository, this.validationTokens),
      provide(WorkspaceMemberRepository, this.workspaceMembers),
      provide(WorkspaceRepository, this.workspaces),
      provide(CsvImportQueueContract, this.csvImportQueue),
      provide(FileBatchQueueContract, this.fileBatchQueue),
      provide(FileImportQueueContract, this.fileImportQueue),
      provide(HttpOutboundContract, this.outbound),
      provide(IdentifierService, this.identifier),
      provide(JobResultContract, this.jobResults),
      provide(LlmCompletionContract, this.llm),
      provide(MailQueueContract, this.mailQueue),
      provide(MailContract, this.mail),
      provide(McpTransportContract, this.mcpTransport),
      provide(NotificationSocketContract, this.notificationSocket),
      provide(PasswordContract, this.password),
      provide(RateLimitContract, this.rateLimit),
      provide(ScriptExecutionContract, this.scripts),
      provide(StorageMigrationQueueContract, this.storageMigrationQueue),
      provide(StorageOptimizationQueueContract, this.optimizationQueue),
      provide(StorageContract, this.storage),
      provide(DateContract, this.date),
      provide(UnitOfWork, new MemoryUnitOfWork()),
    ]
  }

  /** `service` from the container, over this world. */
  build<T>(
    service: Parameters<typeof configureServiceTest<T>>[0]['service'],
    extra: ReadonlyArray<ServiceMock> = [],
  ): T {
    return configureServiceTest({ service, mocks: this.mocks(extra) })
  }
}

/**
 * The decisions of the spec's row guard (`MemoryWorld.restrictRows`), read by
 * row id: a real plugin of the guard composition, not a stand-in for it.
 */
export class RowRestrictions {
  static readonly EXTENSION_ID = 'spec-row-guard'

  readonly hidden = new Set<string>()
  readonly denied = new Map<string, string>()
  /** The reason a new row is refused with; `null` lets every create pass. */
  createDenied: string | null = null
  /** The cut a listing gets (empty: nothing to add). */
  listQuery: QueryFilter = {}

  guard(): RowAccessGuard {
    return {
      pluginKey: `core:${RowRestrictions.EXTENSION_ID}`,
      category: 'restrictive',
      supportsScopeAll: true,
      onTableBound: async (): Promise<Either<HTTPException, GuardBindResult>> =>
        right({ wasCreated: false }),
      adjustListQuery: (): QueryFilter => this.listQuery,
      canRead: (row: Row): GuardAccessDecision => {
        if (this.hidden.has(String(row._id))) return 'deny'
        return 'abstain'
      },
      canWrite: (row: Row | null): GuardWriteDecision => {
        let reason = this.createDenied
        if (row) {
          if (this.hidden.has(String(row._id)))
            return { decision: 'deny', reason: 'hidden' }
          reason = this.denied.get(String(row._id)) ?? null
        }
        if (reason) return { decision: 'deny', reason }
        return { decision: 'abstain' }
      },
      sanitizeWritePayload: (payload: RowPayload): RowPayload => payload,
    }
  }
}
