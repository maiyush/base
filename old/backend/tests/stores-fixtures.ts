import { STORAGE_LOCATION } from '@lowcodejs/shared'
import type {
  AiAccess,
  ErrorLog,
  Evaluation,
  Extension,
  ExtensionWorkspaceState,
  Field,
  Group,
  Logger,
  Menu,
  UserMetadataGroup,
  Notification,
  Permission,
  Reaction,
  RelationshipDefinition,
  RelationshipLink,
  RowFavorite,
  RowFileVersion,
  RowFileBatch,
  Setting,
  Storage,
  Table,
  TableImport,
  User,
  ValidationToken,
  Workspace,
  WorkspaceMember,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import type { Document, WithId } from 'mongodb'

import { PASSWORD_CHANNEL_MODEL } from '#extensions/apps/modules/passwords/models/password-channel'
import { PASSWORD_ENTRY_MODEL } from '#extensions/apps/modules/passwords/models/password-entry'
import type {
  PasswordChannel,
  PasswordEntry,
} from '#extensions/apps/modules/passwords/passwords.types'
import type { BpmProcess } from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import type { BpmProcessDocument } from '#extensions/core/tools/bpm-modeler/models/bpm-process'
import { BPM_PROCESS_MODEL } from '#extensions/core/tools/bpm-modeler/models/bpm-process'
import type { DocTranscriptionConfig } from '#extensions/core/tools/doc-transcription/doc-transcription.types'
import { DOC_TRANSCRIPTION_CONFIG_MODEL } from '#extensions/core/tools/doc-transcription/models/doc-transcription-config'
import type {
  ImportConnection,
  ImportJob,
  ImportPlan,
  ImportConnectionDocument,
} from '#extensions/core/tools/installation-import/ir.types'
import { IMPORT_CONNECTION_MODEL } from '#extensions/core/tools/installation-import/models/import-connection'
import { IMPORT_JOB_MODEL } from '#extensions/core/tools/installation-import/models/import-job'
import { IMPORT_PLAN_MODEL } from '#extensions/core/tools/installation-import/models/import-plan'
import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { CASCADE_DROPDOWN_CONFIG_MODEL } from '#extensions/forms/plugins/cascade-dropdown/models/cascade-dropdown-config'
import type { ConditionalFieldsConfig } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'
import { CONDITIONAL_FIELDS_CONFIG_MODEL } from '#extensions/forms/plugins/conditional-fields/models/conditional-fields-config'
import { AI_ACCESS_MODEL } from '#models/ai-access'
import { ERROR_LOG_MODEL } from '#models/error-log'
import { EVALUATION_MODEL } from '#models/evaluation'
import { EXTENSION_MODEL } from '#models/extension'
import { EXTENSION_WORKSPACE_STATE_MODEL } from '#models/extension-workspace-state'
import { FIELD_MODEL } from '#models/field'
import { LOGGER_MODEL } from '#models/logger'
import { MENU_MODEL } from '#models/menu'
import { NOTIFICATION_MODEL } from '#models/notification'
import { PERMISSION_MODEL } from '#models/permission'
import { REACTION_MODEL } from '#models/reaction'
import { RELATIONSHIP_DEFINITION_MODEL } from '#models/relationship-definition'
import { RELATIONSHIP_LINK_MODEL } from '#models/relationship-link'
import { ROW_FAVORITE_MODEL } from '#models/row-favorite'
import { ROW_FILE_BATCH_MODEL } from '#models/row-file-batch'
import { ROW_FILE_VERSION_MODEL } from '#models/row-file-version'
import { SETTING_MODEL } from '#models/setting'
import { STORAGE_MODEL } from '#models/storage'
import { TABLE_MODEL } from '#models/table'
import { TABLE_IMPORT_MODEL } from '#models/table-import'
import { USER_MODEL } from '#models/user'
import { USER_GROUP_MODEL } from '#models/user-group'
import { USER_METADATA_GROUP_MODEL } from '#models/user-metadata-group'
import { VALIDATION_TOKEN_MODEL } from '#models/validation-token'
import { WORKSPACE_MODEL } from '#models/workspace'
import { WORKSPACE_MEMBER_MODEL } from '#models/workspace-member'
import RelationshipLinkMongoRepository from '#repositories/relationship-link/relationship-link.mongo.repository'
import type { RelationshipLinkRepository } from '#repositories/relationship-link/relationship-link.repository'
import { Database } from '#repositories/shared/database'
import { MongoDocuments } from '#repositories/shared/mongo-documents'
import { USER_REF_PROJECTION, RefLoader } from '#repositories/shared/ref-loader'
import { ScopedCollection } from '#repositories/shared/scoped-collection'
import ValidationTokenService from '#services/validation-token/validation-token.service'

/**
 * The stores for spec fixtures and cleanup, resolved from the container **at
 * call time** (getter), never on import: the spec imports this helper before the
 * `kernel` registers the dependencies.
 *
 * Fixtures and cleanup run under `setScopeFallbackForTests()` (the
 * `unfiltered` plane), so `collection()` does not filter by workspace there — the same as the
 * `Model.deleteMany({})` from before.
 */
/**
 * The raw account documents, for the specs only (see `stores.users`), with the
 * groups (and their permissions) loaded as the application's read brings them.
 */
class UserDocuments extends MongoDocuments<User> {
  constructor() {
    super(Database.systemDb, USER_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const groups = new ScopedCollection(
      Database.systemDb,
      USER_GROUP_MODEL,
    ).unscoped()
    const permissions = new ScopedCollection(
      Database.systemDb,
      PERMISSION_MODEL,
    )
    await Promise.all([
      RefLoader.loadRefs(docs, 'group', groups),
      RefLoader.loadRefs(docs, 'groups', groups),
    ])
    await Promise.all([
      RefLoader.loadRefs(docs, 'group.permissions', permissions),
      RefLoader.loadRefs(docs, 'groups.permissions', permissions),
    ])
  }
}

/** The raw field documents, for the specs only (see `stores.fields`). */
class FieldDocuments extends MongoDocuments<Field> {
  constructor() {
    super(Database.systemDb, FIELD_MODEL)
  }
}

/** The raw doc transcription configs, for the specs only. */
class DocTranscriptionConfigDocuments extends MongoDocuments<DocTranscriptionConfig> {
  constructor() {
    super(Database.systemDb, DOC_TRANSCRIPTION_CONFIG_MODEL)
  }
}

/** The raw conditional-field configs, for the specs only. */
class ConditionalFieldsConfigDocuments extends MongoDocuments<ConditionalFieldsConfig> {
  constructor() {
    super(Database.systemDb, CONDITIONAL_FIELDS_CONFIG_MODEL)
  }
}

/** The raw cascade dropdown configs, for the specs only. */
class CascadeDropdownConfigDocuments extends MongoDocuments<CascadeDropdownConfig> {
  constructor() {
    super(Database.systemDb, CASCADE_DROPDOWN_CONFIG_MODEL)
  }
}

/** The raw BPM processes, for the specs only. */
class BpmProcessDocuments extends MongoDocuments<
  BpmProcess,
  BpmProcessDocument
> {
  constructor() {
    super(Database.systemDb, BPM_PROCESS_MODEL)
  }
}

/** The raw password entries, for the specs only (sealed as stored). */
class PasswordEntryDocuments extends MongoDocuments<PasswordEntry> {
  constructor() {
    super(Database.systemDb, PASSWORD_ENTRY_MODEL)
  }
}

/** The raw password channels, for the specs only. */
class PasswordChannelDocuments extends MongoDocuments<
  Omit<PasswordChannel, 'entriesCount'>
> {
  constructor() {
    super(Database.systemDb, PASSWORD_CHANNEL_MODEL)
  }
}

/** The raw import connections (sealed url), for the specs only. */
class ImportConnectionDocuments extends MongoDocuments<
  ImportConnection,
  ImportConnectionDocument
> {
  constructor() {
    super(Database.systemDb, IMPORT_CONNECTION_MODEL)
  }
}

/** The raw import plans, for the specs only. */
class ImportPlanDocuments extends MongoDocuments<ImportPlan> {
  constructor() {
    super(Database.systemDb, IMPORT_PLAN_MODEL)
  }
}

/** The raw import jobs, for the specs only. */
class ImportJobDocuments extends MongoDocuments<ImportJob> {
  constructor() {
    super(Database.systemDb, IMPORT_JOB_MODEL)
  }
}

/** The raw menu documents, for the specs only (see `stores.menus`). */
class MenuDocuments extends MongoDocuments<Menu> {
  constructor() {
    super(Database.systemDb, MENU_MODEL)
  }
}

/** The raw metadata group documents, for the specs only (see `stores.userMetadataGroups`). */
class UserMetadataGroupDocuments extends MongoDocuments<UserMetadataGroup> {
  constructor() {
    super(Database.systemDb, USER_METADATA_GROUP_MODEL)
  }
}

/**
 * The raw user group documents, for the specs only (see `stores.userGroups`),
 * with the permissions loaded the way every response brings them.
 */
class UserGroupDocuments extends MongoDocuments<Group> {
  constructor() {
    super(Database.systemDb, USER_GROUP_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    await RefLoader.loadRefs(
      docs,
      'permissions',
      new ScopedCollection(Database.systemDb, PERMISSION_MODEL),
    )
  }
}

/** The raw permission documents, for the specs only (see `stores.permissions`). */
class PermissionDocuments extends MongoDocuments<Permission> {
  constructor() {
    super(Database.systemDb, PERMISSION_MODEL)
  }
}

/**
 * The raw table documents, for the specs only (see `stores.tables`), with the
 * fields, groups, logo and owner loaded as the application's read brings them.
 */
class TableDocuments extends MongoDocuments<Table> {
  constructor() {
    super(Database.systemDb, TABLE_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const fields = new ScopedCollection(Database.systemDb, FIELD_MODEL)
    const storage = new ScopedCollection(Database.systemDb, STORAGE_MODEL)
    const users = new ScopedCollection(Database.systemDb, USER_MODEL)

    await Promise.all([
      RefLoader.loadRefs(docs, 'logo', storage),
      RefLoader.loadRefs(docs, 'fields', fields),
      RefLoader.loadRefs(docs, 'groups.fields', fields),
      RefLoader.loadRefs(docs, 'owner', users.unscoped(), USER_REF_PROJECTION),
    ])
  }
}

/** The raw notification documents, for the specs only (see `stores.notification`). */
class NotificationDocuments extends MongoDocuments<Notification> {
  constructor() {
    super(Database.systemDb, NOTIFICATION_MODEL)
  }
}

/** The raw credential documents, for the specs only (see `stores.aiAccesses`). */
class AiAccessDocuments extends MongoDocuments<AiAccess> {
  constructor() {
    super(Database.systemDb, AI_ACCESS_MODEL)
  }
}

/** The raw rating documents, for the specs only (see `stores.evaluations`). */
class EvaluationDocuments extends MongoDocuments<Evaluation> {
  constructor() {
    super(Database.systemDb, EVALUATION_MODEL)
  }
}

/** The raw favorite marks, for the specs only (see `stores.rowFavorites`). */
class RowFavoriteDocuments extends MongoDocuments<RowFavorite> {
  constructor() {
    super(Database.systemDb, ROW_FAVORITE_MODEL)
  }
}

/** The raw file versions, for the specs only (see `stores.rowFileVersions`). */
class RowFileVersionDocuments extends MongoDocuments<RowFileVersion> {
  constructor() {
    super(Database.systemDb, ROW_FILE_VERSION_MODEL)
  }
}

/** The raw file batch documents, for the specs only (see `stores.rowFileBatches`). */
class RowFileBatchDocuments extends MongoDocuments<RowFileBatch> {
  constructor() {
    super(Database.systemDb, ROW_FILE_BATCH_MODEL)
  }
}

/** The raw spreadsheet import sessions, for the specs only (see `stores.tableImports`). */
class TableImportDocuments extends MongoDocuments<TableImport> {
  constructor() {
    super(Database.systemDb, TABLE_IMPORT_MODEL)
  }
}

/** The raw recovery codes, for the specs only (see `stores.validationTokens`). */
class ValidationTokenDocuments extends MongoDocuments<ValidationToken> {
  constructor() {
    super(Database.systemDb, VALIDATION_TOKEN_MODEL)
  }

  /** What the application stores in place of `code`. */
  hashCode(code: string): string {
    return getInstanceByToken<ValidationTokenService>(
      ValidationTokenService,
    ).hashCode(code)
  }
}

/** The raw reaction documents, for the specs only (see `stores.reactions`). */
class ReactionDocuments extends MongoDocuments<Reaction> {
  constructor() {
    super(Database.systemDb, REACTION_MODEL)
  }
}

/** The raw extension catalog documents, for the specs only (see `stores.extensions`). */
class ExtensionDocuments extends MongoDocuments<Extension> {
  constructor() {
    super(Database.systemDb, EXTENSION_MODEL)
  }
}

/** The raw per-workspace extension states, for the specs only. */
class ExtensionWorkspaceStateDocuments extends MongoDocuments<ExtensionWorkspaceState> {
  constructor() {
    super(Database.systemDb, EXTENSION_WORKSPACE_STATE_MODEL)
  }
}

/** The raw relationship definitions, for the specs only (see `stores.relationshipDefinitions`). */
class RelationshipDefinitionDocuments extends MongoDocuments<RelationshipDefinition> {
  constructor() {
    super(Database.systemDb, RELATIONSHIP_DEFINITION_MODEL)
  }
}

/** The raw Mongo N:N links, for the specs only (see `stores.relationshipLinkDocs`). */
class RelationshipLinkDocuments extends MongoDocuments<RelationshipLink> {
  constructor() {
    super(Database.systemDb, RELATIONSHIP_LINK_MODEL)
  }
}

/** The raw Setting documents, for the specs only (see `stores.settings`). */
class SettingDocuments extends MongoDocuments<Setting> {
  constructor() {
    super(Database.systemDb, SETTING_MODEL)
  }
}

/** The raw audit log documents, for the specs only (see `stores.loggers`). */
class LoggerDocuments extends MongoDocuments<Logger> {
  constructor() {
    super(Database.systemDb, LOGGER_MODEL)
  }
}

/** The raw error log documents, for the specs only (see `stores.errorLogs`). */
class ErrorLogDocuments extends MongoDocuments<ErrorLog> {
  constructor() {
    super(Database.systemDb, ERROR_LOG_MODEL)
  }
}

/** The raw file metadata documents, for the specs only (see `stores.storages`). */
class StorageDocuments extends MongoDocuments<Storage> {
  constructor() {
    super(Database.systemDb, STORAGE_MODEL)
  }
}

/**
 * The raw workspace documents, for the specs only (see `stores.workspaces`),
 * with the logo loaded as the application's read brings it.
 */
class WorkspaceDocuments extends MongoDocuments<Workspace> {
  constructor() {
    super(Database.systemDb, WORKSPACE_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const storage = new ScopedCollection(Database.systemDb, STORAGE_MODEL)
    await RefLoader.loadRefs(docs, 'logo', storage.unscoped())
  }
}

/**
 * The raw membership documents, for the specs only (see
 * `stores.workspaceMembers`), with the groups and their permissions loaded as
 * the application's read brings them.
 */
class WorkspaceMemberDocuments extends MongoDocuments<WorkspaceMember> {
  constructor() {
    super(Database.systemDb, WORKSPACE_MEMBER_MODEL)
  }

  override async hydrate(docs: WithId<Document>[]): Promise<void> {
    const groups = new ScopedCollection(
      Database.systemDb,
      USER_GROUP_MODEL,
    ).unscoped()
    await RefLoader.loadRefs(docs, 'groups', groups)
    const permissions = new ScopedCollection(
      Database.systemDb,
      PERMISSION_MODEL,
    )
    await RefLoader.loadRefs(docs, 'groups.permissions', permissions)
  }
}

export const stores = {
  /**
   * The `users` collection for arranging and checking state in the specs.
   * The application reads it only through the `UserRepository`; a spec writes
   * the document as it is stored, without the entity's rules.
   */
  get users(): MongoDocuments<User> {
    return new UserDocuments()
  },
  /**
   * The `ai-accesses` collection for arranging and checking state in the
   * specs. The application reads it only through the `AiAccessRepository`.
   */
  get aiAccesses(): MongoDocuments<AiAccess> {
    return new AiAccessDocuments()
  },
  /**
   * The `user-groups` collection for arranging and checking state in the
   * specs. The application reads it only through the `UserGroupRepository`.
   */
  get userGroups(): MongoDocuments<Group> {
    return new UserGroupDocuments()
  },
  /**
   * The `user-metadata-groups` collection for arranging and checking state in
   * the specs. The application reads it only through the
   * `UserMetadataGroupRepository`.
   */
  get userMetadataGroups(): MongoDocuments<UserMetadataGroup> {
    return new UserMetadataGroupDocuments()
  },
  /**
   * The `storage` collection for arranging and checking state in the specs.
   * The application reads it only through the `StorageRepository`.
   */
  get storages(): MongoDocuments<Storage> {
    return new StorageDocuments()
  },
  /**
   * The `permissions` collection for arranging and checking state in the
   * specs. The application reads it only through the `PermissionRepository`.
   */
  get permissions(): MongoDocuments<Permission> {
    return new PermissionDocuments()
  },
  /**
   * The `fields` collection for arranging and checking state in the specs.
   * The application reads it only through the `FieldRepository`; a spec
   * writes the document as it is stored, without the entity's rules.
   */
  get fields(): MongoDocuments<Field> {
    return new FieldDocuments()
  },
  /**
   * The `tables` collection for arranging and checking state in the specs.
   * The application reads it only through the `TableRepository`; a spec
   * writes the document as it is stored, without the entity's rules.
   */
  get tables(): MongoDocuments<Table> {
    return new TableDocuments()
  },
  /**
   * The `bpm_processes` collection for arranging and checking state in the
   * specs. The application reads and writes it only through the
   * `BpmProcessRepository`.
   */
  get bpmProcess(): MongoDocuments<BpmProcess, BpmProcessDocument> {
    return new BpmProcessDocuments()
  },
  /**
   * The installation import collections for arranging and checking state in
   * the specs. The application reads and writes them only through the
   * `ImportConnectionRepository`, `ImportPlanRepository` and
   * `ImportJobRepository`.
   */
  get importConnections(): MongoDocuments<
    ImportConnection,
    ImportConnectionDocument
  > {
    return new ImportConnectionDocuments()
  },
  get importPlans(): MongoDocuments<ImportPlan> {
    return new ImportPlanDocuments()
  },
  get importJobs(): MongoDocuments<ImportJob> {
    return new ImportJobDocuments()
  },
  /**
   * The `password_entries` and `password_channels` collections for arranging
   * and checking state in the specs. The application reads and writes them
   * only through the `PasswordEntryRepository` and `PasswordChannelRepository`.
   */
  get passwordEntries(): MongoDocuments<PasswordEntry> {
    return new PasswordEntryDocuments()
  },
  get passwordChannels(): MongoDocuments<
    Omit<PasswordChannel, 'entriesCount'>
  > {
    return new PasswordChannelDocuments()
  },
  /**
   * The `conditional_fields_configs` collection for arranging and checking
   * state in the specs. The application reads and writes it only through the
   * `ConditionalFieldsConfigRepository`.
   */
  get conditionalFieldsConfigs(): MongoDocuments<ConditionalFieldsConfig> {
    return new ConditionalFieldsConfigDocuments()
  },
  /**
   * The `cascade_dropdown_field_configs` collection for arranging and checking
   * state in the specs. The application reads and writes it only through the
   * `CascadeDropdownConfigRepository`.
   */
  get cascadeDropdownConfigs(): MongoDocuments<CascadeDropdownConfig> {
    return new CascadeDropdownConfigDocuments()
  },
  /**
   * The `doc_transcription_config` collection for arranging and checking state
   * in the specs. The application reads and writes it only through the
   * `DocTranscriptionConfigRepository`.
   */
  get docTranscriptionConfigs(): MongoDocuments<DocTranscriptionConfig> {
    return new DocTranscriptionConfigDocuments()
  },
  /**
   * The `workspace-members` and `workspaces` collections for arranging and
   * checking state in the specs. The application reads them only through the
   * `WorkspaceMemberRepository` and the `WorkspaceRepository`; a spec writes
   * the document as it is stored, without the entity's rules.
   */
  get workspaceMembers(): MongoDocuments<WorkspaceMember> {
    return new WorkspaceMemberDocuments()
  },
  get workspaces(): MongoDocuments<Workspace> {
    return new WorkspaceDocuments()
  },
  /**
   * The `menus` collection for arranging and checking state in the specs. The
   * application reads it only through the `MenuRepository`; a spec writes the
   * document as it is stored, without the entity's rules.
   */
  get menus(): MongoDocuments<Menu> {
    return new MenuDocuments()
  },
  /**
   * The `relationship-definitions` collection for arranging and checking
   * state in the specs. The application reads it only through the
   * `RelationshipDefinitionRepository`; a spec writes the document as stored.
   */
  get relationshipDefinitions(): MongoDocuments<RelationshipDefinition> {
    return new RelationshipDefinitionDocuments()
  },
  /**
   * The N:N links through the registered repository: the pivot of the
   * driver the suite runs on (a Mongo collection, or a Postgres table per
   * definition), the same the routes read.
   */
  get relationshipLinks(): RelationshipLinkRepository {
    return getInstanceByToken<RelationshipLinkRepository>(
      RelationshipLinkMongoRepository,
    )
  },
  /**
   * The raw `relationship-links` collection, for the cleanup between cases:
   * the repository has no "delete everything", on purpose.
   */
  get relationshipLinkDocs(): MongoDocuments<RelationshipLink> {
    return new RelationshipLinkDocuments()
  },
  /**
   * The raw Setting documents, for arrange and assert in the e2e specs: the
   * application reads them only through the `SettingRepository` (and the
   * `SettingService`, which opens the secrets and loads the clone tables).
   */
  get settings(): MongoDocuments<Setting> {
    return new SettingDocuments()
  },
  /**
   * The `extension-workspace-states` and `extensions` collections for
   * arranging and checking state in the specs. The application reads them
   * only through `ExtensionWorkspaceStateRepository` and
   * `ExtensionRepository`; a spec writes the document as it is stored.
   */
  get extensionWorkspaceStates(): MongoDocuments<ExtensionWorkspaceState> {
    return new ExtensionWorkspaceStateDocuments()
  },
  get extensions(): MongoDocuments<Extension> {
    return new ExtensionDocuments()
  },
  /**
   * The `table-imports` collection for arranging and checking state in the
   * specs; the application reaches it only through the
   * `TableImportRepository`.
   */
  get tableImports(): MongoDocuments<TableImport> {
    return new TableImportDocuments()
  },
  /**
   * The `row-file-batches` collection for arranging and checking state in the
   * specs; the application reaches it only through the
   * `RowFileBatchRepository`.
   */
  get rowFileBatches(): MongoDocuments<RowFileBatch> {
    return new RowFileBatchDocuments()
  },
  /**
   * The `validation-tokens` collection for arranging and checking state in
   * the specs; the application reaches it only through the
   * `ValidationTokenRepository`.
   */
  get validationTokens(): ValidationTokenDocuments {
    return new ValidationTokenDocuments()
  },
  /**
   * The `reactions` collection for arranging and checking state in the
   * specs; the application reaches it only through the `ReactionRepository`.
   */
  get reactions(): MongoDocuments<Reaction> {
    return new ReactionDocuments()
  },
  /**
   * The `evaluations` collection for arranging and checking state in the
   * specs; the application reaches it only through the `EvaluationRepository`.
   */
  get evaluations(): MongoDocuments<Evaluation> {
    return new EvaluationDocuments()
  },
  /**
   * The `row-favorites` collection for arranging and checking state in the
   * specs; the application reaches it only through the `RowFavoriteRepository`.
   */
  get rowFavorites(): MongoDocuments<RowFavorite> {
    return new RowFavoriteDocuments()
  },
  /**
   * The `row-file-versions` collection for arranging and checking state in
   * the specs; the application reaches it only through the
   * `RowFileVersionRepository`.
   */
  get rowFileVersions(): MongoDocuments<RowFileVersion> {
    return new RowFileVersionDocuments()
  },
  /**
   * The `logs` collection for arranging and checking state in the specs. The
   * application reads and writes it only through the `LoggerRepository`.
   */
  get loggers(): MongoDocuments<Logger> {
    return new LoggerDocuments()
  },
  /**
   * The `error_logs` collection for arranging and checking state in the
   * specs. The application reads and writes it only through the
   * `ErrorLogRepository`.
   */
  get errorLogs(): MongoDocuments<ErrorLog> {
    return new ErrorLogDocuments()
  },
  /**
   * The `notifications` collection for arranging and checking state in the
   * specs. The application reads it only through the `NotificationRepository`.
   */
  get notification(): MongoDocuments<Notification> {
    return new NotificationDocuments()
  },
}

/** The query's old `.orFail()`: the fixture assumes the document exists. */
export async function orFail<T>(found: Promise<T | null>): Promise<T> {
  const doc = await found
  if (doc === null) throw new Error('Documento esperado pelo spec nao existe')
  return doc
}

/**
 * A storage file on the local driver (`location` is required and has no
 * default: whoever writes resolves the driver from the workspace Setting).
 * `originalName` follows `filename` when it does not come.
 */
export async function seedStorage(overrides: Document = {}): Promise<Storage> {
  const filename = overrides.filename ?? 'test.txt'
  return stores.storages.create({
    filename,
    mimetype: 'text/plain',
    size: 100,
    originalName: filename,
    location: STORAGE_LOCATION.LOCAL,
    ...overrides,
  })
}
