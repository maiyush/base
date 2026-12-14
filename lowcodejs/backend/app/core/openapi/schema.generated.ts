/**
 * GERADO POR `pnpm openapi:generate`. NAO EDITE A MAO.
 *
 * Cada entrada e o `schema` de uma rota, o mesmo objeto que o Fastify usa
 * para validar a entrada, serializar a saida e alimentar o `@fastify/swagger`.
 * A entrada e o validator Zod de `@lowcodejs/shared` que o handler declara no
 * tipo do `request` (`ValidatedBody<typeof X>`, `ValidatedParts<typeof X, ...>`),
 * validado no kernel pelo `fastify-type-provider-zod` (`RouteSchema`). O resto
 * e derivado do codigo que roda em producao: o caminho e o metodo vem dos
 * decorators, a seguranca e os erros de infraestrutura vem da cadeia
 * `onRequest`, o status vem do `response.status(N)` e os erros de dominio vem
 * do use-case que o handler chama.
 *
 * O que **nao** e derivado e a prosa: ela mora em `export const docs` no
 * proprio controller. Para mudar qualquer coisa neste arquivo, mude o codigo
 * e rode o gerador de novo.
 */
import {
  AccountNotificationDeleteValidator,
  AccountNotificationMarkAsReadValidator,
  AccountNotificationPaginateValidator,
  AccountProfileConfirmEmailValidator,
  AccountProfileUpdateValidator,
  AdministratorAuditLogPaginateValidator,
  AdministratorAuditLogShowValidator,
  AdministratorAuditLogStatsValidator,
  AdministratorErrorLogPaginateValidator,
  AdministratorErrorLogResolveValidator,
  AdministratorErrorLogShowValidator,
  AdministratorErrorLogStatsValidator,
  AdministratorExtensionBulkConfigureTableSettingsValidator,
  AdministratorExtensionConfigureTableScopeValidator,
  AdministratorExtensionToggleValidator,
  AdministratorMenuArchiveValidator,
  AdministratorMenuBulkArchiveValidator,
  AdministratorMenuBulkDeleteValidator,
  AdministratorMenuBulkUnarchiveValidator,
  AdministratorMenuCreateValidator,
  AdministratorMenuDeleteValidator,
  AdministratorMenuExportCsvValidator,
  AdministratorMenuPaginateValidator,
  AdministratorMenuReorderValidator,
  AdministratorMenuShowValidator,
  AdministratorMenuUnarchiveValidator,
  AdministratorMenuUpdateValidator,
  AdministratorSettingTestConnectionValidator,
  AdministratorSettingTestEmailValidator,
  AdministratorSettingTestStorageValidator,
  AdministratorSettingUpdateValidator,
  AdministratorStorageDeleteValidator,
  AdministratorStorageMigrationCleanupValidator,
  AdministratorStorageMigrationStartValidator,
  AdministratorUserArchiveValidator,
  AdministratorUserBulkArchiveValidator,
  AdministratorUserBulkDeleteValidator,
  AdministratorUserBulkUnarchiveValidator,
  AdministratorUserBulkUpdateValidator,
  AdministratorUserCreateValidator,
  AdministratorUserDeleteValidator,
  AdministratorUserExportCsvValidator,
  AdministratorUserGroupArchiveValidator,
  AdministratorUserGroupBulkArchiveValidator,
  AdministratorUserGroupBulkDeleteValidator,
  AdministratorUserGroupBulkUnarchiveValidator,
  AdministratorUserGroupCreateValidator,
  AdministratorUserGroupDeleteValidator,
  AdministratorUserGroupExportCsvValidator,
  AdministratorUserGroupPaginateValidator,
  AdministratorUserGroupShowValidator,
  AdministratorUserGroupUnarchiveValidator,
  AdministratorUserGroupUpdateValidator,
  AdministratorUserLookupShowValidator,
  AdministratorUserLookupValidator,
  AdministratorUserMetadataFieldCreateValidator,
  AdministratorUserMetadataFieldUpdateValidator,
  AdministratorUserMetadataGroupCreateValidator,
  AdministratorUserMetadataGroupDeleteValidator,
  AdministratorUserMetadataGroupFieldDeleteValidator,
  AdministratorUserMetadataGroupReorderValidator,
  AdministratorUserMetadataGroupShowValidator,
  AdministratorUserMetadataGroupUpdateValidator,
  AdministratorUserPaginateValidator,
  AdministratorUserShowValidator,
  AdministratorUserUnarchiveValidator,
  AdministratorUserUpdateValidator,
  AdministratorWorkspaceArchiveValidator,
  AdministratorWorkspaceCreateValidator,
  AdministratorWorkspaceDeleteValidator,
  AdministratorWorkspaceExportValidator,
  AdministratorWorkspaceGroupListValidator,
  AdministratorWorkspaceImportValidator,
  AdministratorWorkspaceListValidator,
  AdministratorWorkspaceMemberInviteValidator,
  AdministratorWorkspaceMemberListValidator,
  AdministratorWorkspaceMemberRemoveValidator,
  AdministratorWorkspaceMemberUpdateGroupsValidator,
  AdministratorWorkspaceSetDefaultValidator,
  AdministratorWorkspaceUnarchiveValidator,
  AdministratorWorkspaceUpdateValidator,
  AuthenticationSessionRequestCodeValidator,
  AuthenticationSessionResetPasswordValidator,
  AuthenticationSessionSignInValidator,
  AuthenticationSessionSignOutValidator,
  AuthenticationSessionSignUpValidator,
  AuthenticationSessionSwitchAccountValidator,
  AuthenticationSessionValidateCodeValidator,
  BpmProcessAnalyzeValidator,
  BpmProcessApplyValidator,
  BpmProcessCreateValidator,
  BpmProcessListValidator,
  BpmProcessRemoveValidator,
  BpmProcessRestoreValidator,
  BpmProcessShowValidator,
  BpmProcessSuggestValidator,
  BpmProcessTrashValidator,
  BpmProcessUpdateValidator,
  CascadeDropdownChildOptionsValidator,
  CascadeDropdownParentOptionsValidator,
  CascadeDropdownSaveConfigValidator,
  CascadeDropdownShowConfigValidator,
  CloneTableCreateValidator,
  ConditionalFieldsUpdateConfigValidator,
  DocTranscriptionUpdateConfigValidator,
  GenerateTestDataEstimateValidator,
  GenerateTestDataGenerateValidator,
  GenerateTestDataStatusValidator,
  InstallationImportConnectionCreateValidator,
  InstallationImportConnectionTableValidator,
  InstallationImportConnectionTablesValidator,
  InstallationImportJobFailuresValidator,
  InstallationImportJobShowValidator,
  InstallationImportJobStartValidator,
  InstallationImportPlanCreateValidator,
  InstallationImportPlanPreviewValidator,
  InstallationImportPlanShowValidator,
  InstallationImportPlanUpdateValidator,
  PasswordsChannelCreateValidator,
  PasswordsChannelDeleteValidator,
  PasswordsChannelUpdateValidator,
  PasswordsEntryCreateValidator,
  PasswordsEntryDeleteValidator,
  PasswordsEntryListValidator,
  PasswordsEntryShowValidator,
  PasswordsEntryUpdateValidator,
  PublicTemplateFontValidator,
  PublicTemplatePreviewValidator,
  PublicTemplateStylesheetValidator,
  RegisterIpRegisterValidator,
  RepositoryInstallValidator,
  SetupStepSubmitAdminValidator,
  SetupStepSubmitDatabaseValidator,
  SetupStepSubmitEmailValidator,
  SetupStepSubmitLogosValidator,
  SetupStepSubmitNameValidator,
  SetupStepSubmitPagingValidator,
  SetupStepSubmitStorageValidator,
  SetupStepSubmitUploadValidator,
  TablesImportExportTableExportArchiveValidator,
  TablesImportExportTableExportValidator,
  TablesImportExportTableImportValidator,
  WorkspaceAiAccessCreateValidator,
  WorkspaceAiAccessListValidator,
  WorkspaceAiAccessRevokeValidator,
  WorkspaceFieldAddCategoryValidator,
  WorkspaceFieldAddDropdownOptionValidator,
  WorkspaceFieldArchiveValidator,
  WorkspaceFieldCategoryPermissionsValidator,
  WorkspaceFieldCopyCategoryValidator,
  WorkspaceFieldCreateValidator,
  WorkspaceFieldDeleteCategoryValidator,
  WorkspaceFieldDeleteValidator,
  WorkspaceFieldEditCategoryValidator,
  WorkspaceFieldGroupArchiveValidator,
  WorkspaceFieldGroupCreateValidator,
  WorkspaceFieldGroupListValidator,
  WorkspaceFieldGroupShowValidator,
  WorkspaceFieldGroupUnarchiveValidator,
  WorkspaceFieldGroupUpdateValidator,
  WorkspaceFieldShowValidator,
  WorkspaceFieldSuggestSlugValidator,
  WorkspaceFieldUnarchiveValidator,
  WorkspaceFieldUpdateValidator,
  WorkspaceFileBatchCommitValidator,
  WorkspaceFileBatchStatusValidator,
  WorkspaceFileBatchUploadValidator,
  WorkspaceFileChangesValidator,
  WorkspaceFileCompleteValidator,
  WorkspaceFileCreateValidator,
  WorkspaceFileDeleteValidator,
  WorkspaceFileDownloadValidator,
  WorkspaceFilePartsValidator,
  WorkspaceFileReceivePartValidator,
  WorkspacePageShowValidator,
  WorkspaceRelationshipCreateValidator,
  WorkspaceRelationshipDeleteValidator,
  WorkspaceRelationshipLinkValidator,
  WorkspaceRelationshipListBySideValidator,
  WorkspaceRelationshipReorderValidator,
  WorkspaceRelationshipUnlinkValidator,
  WorkspaceRelationshipUpdateValidator,
  WorkspaceRowArchiveValidator,
  WorkspaceRowAutoSaveValidator,
  WorkspaceRowBulkArchiveValidator,
  WorkspaceRowBulkCategoryValidator,
  WorkspaceRowBulkDeleteValidator,
  WorkspaceRowBulkMoveListValidator,
  WorkspaceRowBulkUnarchiveValidator,
  WorkspaceRowBulkUpdateValidator,
  WorkspaceRowCreateValidator,
  WorkspaceRowDeleteValidator,
  WorkspaceRowEvaluationValidator,
  WorkspaceRowExportCsvValidator,
  WorkspaceRowFavoriteValidator,
  WorkspaceRowFavoritesValidator,
  WorkspaceRowFileVersionCreateValidator,
  WorkspaceRowFileVersionRestoreValidator,
  WorkspaceRowFileVersionsValidator,
  WorkspaceRowForumMentionsValidator,
  WorkspaceRowForumMessageCreateValidator,
  WorkspaceRowForumMessageDeleteValidator,
  WorkspaceRowForumMessageMentionReadValidator,
  WorkspaceRowForumMessageUpdateValidator,
  WorkspaceRowGoogleDriveDocumentCreateValidator,
  WorkspaceRowGoogleDriveInsertValidator,
  WorkspaceRowGroupAutoSaveValidator,
  WorkspaceRowGroupCreateValidator,
  WorkspaceRowGroupDeleteValidator,
  WorkspaceRowGroupExportCsvValidator,
  WorkspaceRowGroupListValidator,
  WorkspaceRowGroupPaginateValidator,
  WorkspaceRowGroupShowValidator,
  WorkspaceRowGroupUpdateValidator,
  WorkspaceRowHistoryValidator,
  WorkspaceRowImportCsvStatusValidator,
  WorkspaceRowImportCsvTemplateValidator,
  WorkspaceRowImportCsvValidator,
  WorkspaceRowMentionCandidatesValidator,
  WorkspaceRowPaginateValidator,
  WorkspaceRowPreviewValidator,
  WorkspaceRowPurgeValidator,
  WorkspaceRowReactionValidator,
  WorkspaceRowReorderValidator,
  WorkspaceRowShowBySlugValidator,
  WorkspaceRowShowValidator,
  WorkspaceRowUnarchiveValidator,
  WorkspaceRowUpdateValidator,
  WorkspaceTableArchiveValidator,
  WorkspaceTableBulkArchiveValidator,
  WorkspaceTableBulkUnarchiveValidator,
  WorkspaceTableCreateValidator,
  WorkspaceTableDeleteValidator,
  WorkspaceTableExportCsvValidator,
  WorkspaceTableImportAnalyzeValidator,
  WorkspaceTableImportCommitValidator,
  WorkspaceTableImportErrorsCsvValidator,
  WorkspaceTableImportPreviewColumnValidator,
  WorkspaceTableImportStatusValidator,
  WorkspaceTablePaginateValidator,
  WorkspaceTableSchemaImportValidator,
  WorkspaceTableShowValidator,
  WorkspaceTableUnarchiveValidator,
  WorkspaceTableUpdateValidator,
} from '@lowcodejs/shared'
import type { FastifySchema } from 'fastify'

import { OpenApiResponse } from '#core/openapi/response'
import type { SchemaObject } from '#core/openapi/types'

export const SCHEMAS: Record<string, FastifySchema> = {
  'DELETE /e/apps/passwords/channels/{channelId}': {
    tags: ['Extensões'],
    summary: 'Exclui um canal e todas as suas senhas (apenas o dono)',
    security: [{ cookieAuth: [] }],
    params: PasswordsChannelDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { _id: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_OWNER_REQUIRED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas o dono do canal pode excluí-lo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'PASSWORDS_CHANNEL_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_CHANNEL_REMOVE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao excluir canal de senhas.',
        },
      ),
    },
  },

  'DELETE /e/apps/passwords/channels/{channelId}/entries/{entryId}': {
    tags: ['Extensões'],
    summary: 'Exclui uma senha do canal',
    security: [{ cookieAuth: [] }],
    params: PasswordsEntryDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { _id: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas membros do canal podem excluir senhas.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'PASSWORDS_CHANNEL_NOT_FOUND',
          'PASSWORDS_ENTRY_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado · Senha não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_ENTRY_REMOVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao excluir senha.' },
      ),
    },
  },

  'DELETE /files/{_id}': {
    tags: ['Armazenamento'],
    summary: 'Abortar upload em andamento',
    description:
      'Descarta as partes já enviadas ao armazenamento e remove o registro PENDING. Não alcança arquivo já concluído — para esse, use DELETE /storage/:_id.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFileDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['FILE_UPLOAD_NOT_FOUND'], {
        description: 'Recurso não encontrado. Upload não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /menu/bulk-delete': {
    tags: ['Menu'],
    summary: 'Excluir itens de menu permanentemente em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorMenuBulkDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_BULK_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /menu/purge': {
    tags: ['Menu'],
    summary: 'Esvaziar a lixeira de itens de menu',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_PURGE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /menu/{_id}': {
    tags: ['Menu'],
    summary: 'Remover item de menu permanentemente',
    security: [{ cookieAuth: [] }],
    params: AdministratorMenuDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['MENU_NOT_FOUND'], {
        description: 'Recurso não encontrado. Menu não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['MENU_HAS_CHILDREN', 'MENU_NOT_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Menu não está na lixeira · O item tem subitens ativos; envie-os para a lixeira antes.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /notifications/{_id}': {
    tags: ['Notificações'],
    summary: 'Remover notificação permanentemente',
    description: 'Exclui uma notificação do usuário autenticado.',
    security: [{ cookieAuth: [] }],
    params: AccountNotificationDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { ok: { type: 'boolean' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['NOTIFICATION_NOT_FOUND'], {
        description: 'Recurso não encontrado. Notificação não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_NOTIFICATION_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /storage/{_id}': {
    tags: ['Armazenamento'],
    summary: 'Remover arquivo permanentemente',
    description:
      'Remove permanentemente um arquivo do banco de dados e do sistema de arquivos. Esta ação não pode ser desfeita',
    security: [{ cookieAuth: [] }],
    params: AdministratorStorageDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { message: {}, deletedAt: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['STORAGE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Arquivo não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['STORAGE_IN_USE'], {
        description:
          'Conflito com o estado atual. Arquivo em uso por um registro.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_STORAGE_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /tables/purge': {
    tags: ['Tabelas'],
    summary: 'Esvaziar a lixeira de tabelas',
    description:
      'Exclui permanentemente todas as tabelas na lixeira, incluindo seus campos e coleções dinâmicas. Esta ação não pode ser desfeita.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_PURGE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /tables/{slug}': {
    tags: ['Tabelas'],
    summary: 'Remover tabela permanentemente',
    description:
      'Exclui permanentemente uma tabela, seus campos e a coleção dinâmica de registros. Esta ação não pode ser desfeita.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['TABLE_NOT_ARCHIVED'], {
        description:
          'Conflito com o estado atual. Tabela deve estar na lixeira antes da exclusão permanente.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /tables/{slug}/ai-access/{_id}': {
    tags: ['Tabelas'],
    summary: 'Revogar uma credencial de agente',
    description:
      'Derruba a credencial na hora: a proxima chamada do agente ja e recusada. So alcanca credencial gerada por quem chama, neste quadro.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceAiAccessRevokeValidator,
    response: {
      200: {
        type: 'object',
        properties: { _id: { type: 'string' }, revokedAt: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['RESOURCE_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Credencial não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_AI_ACCESS_REVOKE_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível revogar a credencial.',
        },
      ),
    },
  },

  'DELETE /tables/{slug}/fields/{_id}': {
    tags: ['Campos'],
    summary: 'Remover campo permanentemente',
    description:
      'Exclui permanentemente um campo que está na lixeira. O campo deve estar na lixeira antes da exclusão permanente. Suporta exclusão de campos dentro de grupos via query param group.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldDeleteValidator.shape.params,
    querystring: WorkspaceFieldDeleteValidator.shape.query,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NATIVE_FIELD_CANNOT_BE_DELETED',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campos nativos não podem ser excluídos permanentemente · Campo está bloqueado e não pode ser excluído permanentemente.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_NOT_ARCHIVED',
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Campo deve estar na lixeira antes da exclusão permanente · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/fields/{_id}/category/{categoryId}': {
    tags: ['Campos'],
    summary: 'Excluir opção de categoria',
    description:
      'Remove uma opção de categoria (e seus descendentes) da árvore de um campo do tipo CATEGORY e desvincula a referência de todos os registros que a utilizam.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldDeleteCategoryValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          field: {},
          removedIds: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_TYPE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo não é do tipo CATEGORY · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['CATEGORY_NOT_FOUND', 'FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Categoria não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_DELETE_CATEGORY_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/relationships/{id}': {
    tags: ['Relacionamentos'],
    summary: 'Remover relacionamento permanentemente',
    description:
      'Faz soft-delete da RelationshipDefinition e remove todos os seus vínculos.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRelationshipDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['RELATIONSHIP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Relacionamento não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/relationships/{id}/links/{linkId}': {
    tags: ['Relacionamentos'],
    summary: 'Desvincular registros',
    description: 'Remove um vínculo (RelationshipLink) pelo seu id.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRelationshipUnlinkValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_REQUIRED',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório: vincule outro registro antes de desvincular · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode alterar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'RELATIONSHIP_LINK_NOT_FOUND',
          'RELATIONSHIP_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Relacionamento não encontrado · Vínculo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_UNLINK_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/rows/bulk-delete': {
    tags: ['Registros'],
    summary: 'Excluir registros permanentemente em lote',
    description:
      'Exclui permanentemente múltiplos registros de uma tabela. Operação irreversível (hard delete).',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowBulkDeleteValidator.shape.params,
    body: WorkspaceRowBulkDeleteValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_ROW` na tabela. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_DELETE_RESTRICT',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Não é possível excluir: existe vínculo que impede a remoção · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_BULK_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/rows/purge': {
    tags: ['Registros'],
    summary: 'Esvaziar a lixeira de registros',
    description:
      'Exclui permanentemente todos os registros que estão na lixeira de uma tabela. Operação irreversível.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowPurgeValidator,
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_ROW` na tabela. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_DELETE_RESTRICT',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Não é possível excluir: existe vínculo que impede a remoção · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_PURGE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/rows/{_id}': {
    tags: ['Registros'],
    summary: 'Remover registro permanentemente',
    description:
      'Exclui permanentemente um registro de uma tabela. Esta ação não pode ser desfeita e remove todos os dados associados.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'PERMANENT_DELETE_MASTER_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode remover os seus próprios registros · Apenas MASTER exclui registro permanentemente.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_DELETE_RESTRICT',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_NOT_ARCHIVED',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Registro deve estar na lixeira antes da exclusão permanente · Não é possível excluir: existe vínculo que impede a remoção · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/rows/{_id}/forum/messages/{messageId}': {
    tags: ['Registros'],
    summary: 'Exclui a própria mensagem de fórum no canal (registro)',
    description:
      'Remove uma mensagem do registro de uma tabela com estilo FORUM. Apenas o autor da mensagem pode excluí-la.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowForumMessageDeleteValidator,
    response: {
      200: OpenApiResponse.detail('workspace/rows/forum-message-delete'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FORUM_MESSAGES_FIELD_NOT_FOUND',
          'FORUM_TABLE_REQUIRED',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo · Este recurso existe apenas em tabelas de fórum · Campo de mensagens do fórum não encontrado.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'FORUM_CHANNEL_ACCESS_DENIED',
          'FORUM_MESSAGE_AUTHOR_REQUIRED',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Sem permissão para excluir mensagens neste canal · Apenas o autor pode excluir esta mensagem.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FORUM_MESSAGE_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Mensagem não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FORUM_MESSAGE_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}': {
    tags: ['Registros de Grupo'],
    summary: 'Remover item do grupo permanentemente',
    description:
      'Remove permanentemente um item (subdocumento) do array de um campo FIELD_GROUP dentro de uma row. É um hard delete.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode remover os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'GROUP_NOT_FOUND',
          'ITEM_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado · Item não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_DELETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'DELETE /tools/bpm-modeler/{_id}': {
    tags: ['Tools'],
    summary: 'Excluir processo definitivamente',
    description: 'Só o que já está na lixeira.',
    security: [{ cookieAuth: [] }],
    params: BpmProcessRemoveValidator,
    response: {
      200: OpenApiResponse.detail('core/tools/bpm-modeler/processes/remove'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao excluir processo.' },
      ),
    },
  },

  'DELETE /user-group/bulk-delete': {
    tags: ['Grupos de Usuários'],
    summary: 'Excluir grupos permanentemente em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserGroupBulkDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_BULK_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /user-group/purge': {
    tags: ['Grupos de Usuários'],
    summary: 'Esvaziar a lixeira de grupos',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_PURGE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /user-group/{_id}': {
    tags: ['Grupos de Usuários'],
    summary: 'Remover grupo permanentemente',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserGroupDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SYSTEM_GROUP_PROTECTED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Grupos do sistema não podem ser excluídos.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_GROUP_NOT_FOUND'], {
        description: 'Recurso não encontrado. Grupo não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['GROUP_HAS_USERS', 'USER_GROUP_NOT_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Grupo não está na lixeira · Grupo possui usuários atribuídos.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /user-metadata-groups/{_id}': {
    tags: ['Metadados do Usuário'],
    summary: 'Remover grupo de metadados permanentemente',
    description:
      'Sends the group to the trash. The values already stored in the users stay, but are no longer read. MASTER only.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserMetadataGroupDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_METADATA_GROUP_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /user-metadata-groups/{_id}/fields/{slug}': {
    tags: ['Metadados do Usuário'],
    summary: 'Delete a user metadata group field',
    description:
      'Removes the field from the group. The values already stored in the users stay, but are no longer read. MASTER only.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserMetadataGroupFieldDeleteValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_FIELD_NOT_FOUND', 'USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado · Campo de metadados não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_DELETE_ERROR',
          'SERVER_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /users/bulk-delete': {
    tags: ['Usuários'],
    summary: 'Excluir usuários permanentemente em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserBulkDeleteValidator,
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['CANNOT_DELETE_SELF'], {
        description:
          'Conflito com o estado atual. Você não pode excluir a si mesmo.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_BULK_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /users/purge': {
    tags: ['Usuários'],
    summary: 'Esvaziar a lixeira de usuários',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { deleted: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_PURGE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /users/{_id}': {
    tags: ['Usuários'],
    summary: 'Remover usuário permanentemente',
    description:
      'Exclui da lixeira, em definitivo, um usuário sem tabelas ativas',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'ACCOUNT_REMOVAL_INSTALLATION_ONLY',
          'CANNOT_DELETE_MASTER',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas MASTER pode excluir uma conta MASTER · Esta conta também existe fora deste ambiente: só quem gerencia usuários na instalação a remove. Para tirá-la deste ambiente, remova o membro.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['CANNOT_DELETE_SELF', 'OWNER_OF_TABLES', 'USER_NOT_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Você não pode excluir a si mesmo · Usuário não está na lixeira · Usuário é dono de tabelas ativas.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_DELETE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'DELETE /workspaces/{_id}': {
    tags: ['Workspaces'],
    summary: 'Remover ambiente permanentemente',
    description:
      'Apaga de vez um workspace que está na lixeira: membros, settings, documentos do ambiente, o banco de dados das tabelas e os arquivos.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceDeleteValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['WORKSPACE_IS_DEFAULT', 'WORKSPACE_NOT_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Envie o ambiente para a lixeira antes de excluí-lo definitivamente · O ambiente padrão não pode ser excluído.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_DELETE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao excluir workspace definitivamente.',
        },
      ),
    },
  },

  'DELETE /workspaces/{_id}/members/{userId}': {
    tags: ['Workspaces'],
    summary: 'Remover membro',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceMemberRemoveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_TARGET_MISSING'],
        { description: 'Requisição inválida. Ambiente não informado.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['WORKSPACE_MEMBER_NOT_FOUND', 'WORKSPACE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Workspace não encontrado · Membro não encontrado neste workspace.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['WORKSPACE_LAST_ADMIN'], {
        description:
          'Conflito com o estado atual. Não é possível remover o último administrador do workspace.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_MEMBER_REMOVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao remover membro.' },
      ),
    },
  },

  'GET /': {
    tags: ['Início'],
    summary: 'Página inicial com redirecionamento para a documentação',
    description: 'Redireciona para a documentação da API',
    response: {
      302: OpenApiResponse.nothing('Redirecionamento'),
      500: OpenApiResponse.buildErrorResponse(500, ['SERVER_ERROR'], {
        description: 'Erro interno do servidor.',
      }),
    },
  },

  'GET /.well-known/lowcodejs.json': {
    tags: ['Instância'],
    summary: 'Descoberta da instalacao',
    description:
      'Diz o que esta instalacao e e onde fica o endpoint MCP dela. Publico e sem autenticacao: e o que permite apontar um agente para qualquer instalacao LowCodeJS sem saber de antemao como ela esta montada. Nao lista quadro, usuario nem ambiente — descoberta e sobre a instalacao, e o que ha dentro dela continua exigindo credencial.',
    response: {
      200: {
        type: 'object',
        properties: {
          product: { type: 'string', enum: ['lowcodejs'] },
          api: { type: 'string' },
          app: { type: 'string' },
          mcp: {
            type: 'object',
            properties: {
              url: { type: 'string' },
              transport: { type: 'string', enum: ['http'] },
              auth: { type: 'string' },
              workspaceHeader: { type: 'string' },
            },
            additionalProperties: true,
          },
          version: {
            type: 'object',
            properties: {
              commit: { type: 'string', nullable: true },
              buildTime: { type: 'string', nullable: true },
            },
            additionalProperties: true,
          },
        },
        additionalProperties: true,
      },
      500: OpenApiResponse.buildErrorResponse(500, ['SERVER_ERROR'], {
        description: 'Erro interno do servidor.',
      }),
    },
  },

  'GET /authentication/accounts': {
    tags: ['Autenticação'],
    summary: 'Listar contas autenticadas',
    description:
      'Lista as contas autenticadas neste navegador usando os cookies httpOnly de refresh token.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { activeAccountId: {}, accounts: {} },
        additionalProperties: true,
      },
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_ACCOUNTS_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /e/apps/dashboard/stats': {
    tags: ['Extensões'],
    summary: 'Estatísticas agregadas para o módulo Dashboard',
    description:
      'Retorna contagens, séries temporais e atividades recentes do sistema. Blindado por ExtensionActiveMiddleware (apps/modules/dashboard).',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: {
          totals: {
            type: 'object',
            properties: {
              tables: { type: 'number' },
              users: { type: 'number' },
              records: { type: 'number' },
              activeUsers: { type: 'number' },
            },
            additionalProperties: true,
          },
          tablesPerMonth: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                month: { type: 'string' },
                tables: { type: 'number' },
              },
              additionalProperties: true,
            },
          },
          usersByStatus: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                status: {},
                value: { type: 'number' },
                fill: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          recentActivity: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                type: {
                  type: 'string',
                  enum: ['table_created', 'user_created'],
                },
                description: { type: 'string' },
                time: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
        ],
        {
          description:
            'Requisição inválida. Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['DASHBOARD_STATS_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao calcular estatísticas do dashboard.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /e/apps/passwords/channels': {
    tags: ['Extensões'],
    summary: 'Lista os canais de senhas visíveis ao usuário',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            _id: { type: 'string' },
            name: { type: 'string' },
            description: { type: 'string', nullable: true },
            private: { type: 'boolean' },
            owner: {
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    _id: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                { type: 'string' },
              ],
            },
            members: {
              type: 'array',
              items: {
                anyOf: [
                  {
                    type: 'object',
                    properties: {
                      _id: { type: 'string' },
                      name: { type: 'string' },
                      email: { type: 'string' },
                    },
                    additionalProperties: true,
                  },
                  { type: 'string' },
                ],
              },
            },
            entriesCount: { type: 'number' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
          },
          additionalProperties: true,
        },
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_CHANNEL_LIST_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao listar canais de senhas.',
        },
      ),
    },
  },

  'GET /e/apps/passwords/channels/{channelId}/entries': {
    tags: ['Extensões'],
    summary: 'Lista as senhas de um canal, sem o segredo',
    security: [{ cookieAuth: [] }],
    params: PasswordsEntryListValidator,
    response: {
      200: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            _id: { type: 'string' },
            channel: { type: 'string' },
            title: { type: 'string' },
            username: { type: 'string', nullable: true },
            url: { type: 'string', nullable: true },
            notes: { type: 'string', nullable: true },
            author: {
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    _id: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                { type: 'string' },
              ],
            },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
          },
          additionalProperties: true,
        },
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_ACCESS_DENIED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Você não tem acesso a este canal.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'PASSWORDS_CHANNEL_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_ENTRY_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao listar senhas.' },
      ),
    },
  },

  'GET /e/apps/passwords/channels/{channelId}/entries/{entryId}': {
    tags: ['Extensões'],
    summary: 'Lê uma senha do canal, decifrada',
    description:
      'A entrada com o segredo e as notas abertos, para revelar, copiar ou editar. A listagem do canal sai sem o segredo.',
    security: [{ cookieAuth: [] }],
    params: PasswordsEntryShowValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          channel: { type: 'string' },
          title: { type: 'string' },
          username: { type: 'string', nullable: true },
          url: { type: 'string', nullable: true },
          secret: { type: 'string' },
          notes: { type: 'string', nullable: true },
          author: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  _id: { type: 'string' },
                  name: { type: 'string' },
                  email: { type: 'string' },
                },
                additionalProperties: true,
              },
              { type: 'string' },
            ],
          },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_ACCESS_DENIED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Você não tem acesso a este canal.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'PASSWORDS_CHANNEL_NOT_FOUND',
          'PASSWORDS_ENTRY_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado · Senha não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_ENTRY_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao ler a senha.' },
      ),
    },
  },

  'GET /e/core/repository/apps': {
    tags: ['Extensões'],
    summary: 'Lista os apps publicados no repositório configurado',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            description: { type: 'string' },
            category: { type: 'string' },
            version: { type: 'string' },
            author: { type: 'string' },
            tables: { type: 'array', items: { type: 'string' } },
            fileUrl: { type: 'string' },
            installable: { type: 'boolean' },
            notInstallableReason: { type: 'string' },
          },
          additionalProperties: true,
        },
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['REPOSITORY_CATALOG_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      502: OpenApiResponse.buildErrorResponse(502, ['REPOSITORY_UNREACHABLE'], {
        description:
          'Falha ao falar com um serviço externo. O repositório de apps não respondeu como esperado.',
      }),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['REPOSITORY_DISABLED', 'REPOSITORY_NOT_CONFIGURED'],
        {
          description:
            'Serviço indisponível. O repositório de apps está desativado nesta instalação. · Nenhum endereço de repositório configurado. Defina-o em Configurações.',
        },
      ),
    },
  },

  'GET /e/core/repository/catalog': {
    tags: ['Extensões'],
    summary: 'Publica o catálogo de apps desta instalação (leitura pública)',
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _id: { type: 'string' },
                arquivo: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      url: { type: 'string' },
                      originalName: { type: 'string' },
                      size: { type: 'number' },
                    },
                    additionalProperties: true,
                  },
                },
                installable: { type: 'boolean' },
                notInstallableReason: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
        ],
        {
          description:
            'Requisição inválida. Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'REPOSITORY_CATALOG_NOT_PUBLISHED',
          'REPOSITORY_CATALOG_TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Esta instalação não publica catálogo de apps.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['REPOSITORY_CATALOG_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível ler o catálogo de apps.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['REPOSITORY_NO_DEFAULT_WORKSPACE'],
        {
          description:
            'Serviço indisponível. Esta instalação não tem ambiente padrão para publicar o catálogo.',
        },
      ),
    },
  },

  'GET /error-logs/paginated': {
    tags: ['Histórico de erros'],
    summary: 'Listar erros com paginação',
    description:
      'Lista os erros capturados pelo hook de resposta, com filtro por status, período e estado de resolução',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorErrorLogPaginateValidator,
    response: {
      200: {
        type: 'object',
        properties: { meta: {}, data: { type: 'array', items: {} } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_ERROR_LOG_PAGINATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /error-logs/stats': {
    tags: ['Histórico de erros'],
    summary: 'Totais do histórico de erros',
    description:
      'Retorna o total de registros, os de hoje e a divisão entre erros do servidor (5xx) e do cliente (4xx), com os mesmos filtros da listagem paginada',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorErrorLogStatsValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          total: { type: 'number' },
          today: { type: 'number' },
          server: { type: 'number' },
          client: { type: 'number' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_ERROR_LOG_STATS_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /error-logs/{id}': {
    tags: ['Histórico de erros'],
    summary: 'Detalhar erro',
    description:
      'Retorna um registro de erro HTTP específico pelo seu ID, com o usuário da requisição quando houver',
    security: [{ cookieAuth: [] }],
    params: AdministratorErrorLogShowValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ERROR_LOG_NOT_FOUND'], {
        description: 'Recurso não encontrado. Registro de erro não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_ERROR_LOG_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /extensions': {
    tags: ['Extensões'],
    summary: 'Listar extensões',
    description:
      'Retorna todas as extensões descobertas pelo loader, incluindo desativadas e indisponíveis. Exige a capacidade MANAGE_TOOLS.',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection('administrator/extensions/list'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_TOOLS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_EXTENSION_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /extensions/active': {
    tags: ['Extensões'],
    summary: 'Lista extensões ativas (enabled + available)',
    description:
      'Retorna apenas extensões ativadas e disponíveis, sem manifestSnapshot. Disponível para qualquer usuário autenticado; usado pela sidebar e pelos slots.',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection('administrator/extensions/active'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_EXTENSION_ACTIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /files/changes': {
    tags: ['Armazenamento'],
    summary: 'Listar mudanças desde um marco',
    description:
      'Arquivos criados, alterados ou apagados depois do timestamp informado, já com URL pré-assinada de download quando aplicável. Alimenta o agente de sincronização: deleção entra pela data, e não só a criação, senão o agente nunca saberia que um arquivo sumiu do remoto.',
    security: [{ cookieAuth: [] }],
    querystring: WorkspaceFileChangesValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                downloadUrl: { type: 'string', nullable: true },
                deleted: { type: 'boolean' },
              },
              additionalProperties: true,
            },
          },
          since: { type: 'string', nullable: true },
          hasMore: { type: 'boolean' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_CHANGES_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível listar as mudanças dos arquivos.',
        },
      ),
    },
  },

  'GET /files/{_id}/download': {
    tags: ['Armazenamento'],
    summary: 'Obter URL de download',
    description:
      'Devolve uma URL pré-assinada com expiração para baixar o arquivo direto do armazenamento. A URL final e permanente do objeto nunca é exposta.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFileDownloadValidator.shape.params,
    querystring: WorkspaceFileDownloadValidator.shape.query,
    response: {
      200: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          filename: { type: 'string' },
          originalName: { type: 'string' },
          mimetype: { type: 'string' },
          size: { type: 'number' },
          expiresIn: { type: 'number' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['FILE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Arquivo não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_DOWNLOAD_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível gerar o link de download.',
        },
      ),
    },
  },

  'GET /files/{_id}/parts': {
    tags: ['Armazenamento'],
    summary: 'Consultar partes já enviadas',
    description:
      'Lista as partes que o armazenamento já recebeu e devolve URLs pré-assinadas novas apenas para as que faltam. É o que permite retomar um upload interrompido a partir da primeira parte ausente, em vez de recomeçar do zero.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFilePartsValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          uploadId: { type: 'string', nullable: true },
          partSize: { type: 'number' },
          partCount: { type: 'number' },
          uploaded: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                partNumber: { type: 'number' },
                eTag: { type: 'string' },
                size: { type: 'number' },
              },
              additionalProperties: true,
            },
          },
          parts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                partNumber: { type: 'number' },
                url: { type: 'string' },
                headers: {},
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['FILE_UPLOAD_NOT_FOUND'], {
        description: 'Recurso não encontrado. Upload não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_PARTS_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível consultar as partes enviadas.',
        },
      ),
    },
  },

  'GET /health-check': {
    tags: ['Saúde'],
    summary: 'Verificação de saúde da aplicação',
    description:
      'Liveness: o processo esta de pe e responde. Nao consulta banco nem frontend (_standards/architecture.md §7): probe que depende do vizinho reinicia um app saudavel porque o outro caiu.',
    response: {
      200: OpenApiResponse.open('Sucesso'),
      500: OpenApiResponse.buildErrorResponse(500, ['SERVER_ERROR'], {
        description: 'Erro interno do servidor.',
      }),
    },
  },

  'GET /logs/paginated': {
    tags: ['Logs'],
    summary: 'Listar logs com paginação',
    description:
      'Retorna uma lista paginada de registros de log com busca e filtro de lixeira opcionais',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorAuditLogPaginateValidator,
    response: {
      200: OpenApiResponse.paginated('administrator/audit-logs/paginate'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_AUDIT_LOG_PAGINATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /logs/stats': {
    tags: ['Logs'],
    summary: 'Totais do histórico de auditoria',
    description:
      'Retorna o total de registros, os criados hoje e a contagem por ação, com os mesmos filtros da listagem paginada',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorAuditLogStatsValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          total: { type: 'number' },
          today: { type: 'number' },
          byAction: {
            type: 'object',
            additionalProperties: { type: 'number' },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_AUDIT_LOG_STATS_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /logs/{_id}': {
    tags: ['Logs'],
    summary: 'Detalhar log',
    description:
      'Retorna um registro de log específico pelo seu ID, com usuário, criador e modificador populados',
    security: [{ cookieAuth: [] }],
    params: AdministratorAuditLogShowValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['LOGGER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Registro de log não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_AUDIT_LOG_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /menu': {
    tags: ['Menu'],
    summary: 'Listar itens de menu',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection('administrator/menus/list'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /menu/exports/csv': {
    tags: ['Menu'],
    summary: 'Exportar itens de menu em CSV',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorMenuExportCsvValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_EXPORT_CSV_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /menu/paginated': {
    tags: ['Menu'],
    summary: 'Listar itens de menu com paginação',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorMenuPaginateValidator,
    response: {
      200: OpenApiResponse.paginated('administrator/menus/paginate'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_PAGINATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /menu/{_id}': {
    tags: ['Menu'],
    summary: 'Detalhar item de menu',
    security: [{ cookieAuth: [] }],
    params: AdministratorMenuShowValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          children: { type: 'array', items: {} },
          parent: {
            type: 'object',
            properties: {
              _id: { type: 'string' },
              name: { type: 'string' },
              slug: { type: 'string' },
              type: { type: 'string' },
            },
            additionalProperties: true,
            nullable: true,
          },
          table: {
            type: 'object',
            properties: {
              _id: { type: 'string' },
              name: { type: 'string' },
              slug: { type: 'string' },
              type: { type: 'string' },
            },
            additionalProperties: true,
            nullable: true,
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['MENU_NOT_FOUND'], {
        description: 'Recurso não encontrado. Menu não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /notifications/paginated': {
    tags: ['Notificações'],
    summary: 'Listar notificações com paginação',
    description:
      'Retorna as notificações do usuário autenticado, com filtro opcional por não lidas.',
    security: [{ cookieAuth: [] }],
    querystring: AccountNotificationPaginateValidator,
    response: {
      200: OpenApiResponse.paginated('account/notifications/paginate'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_NOTIFICATION_PAGINATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /notifications/unread-count': {
    tags: ['Notificações'],
    summary: 'Contar notificações não lidas',
    description:
      'Retorna a quantidade de notificações não lidas do usuário autenticado.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { count: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_NOTIFICATION_UNREAD_COUNT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /openapi.json': {
    tags: ['Instância'],
    summary: 'Documento OpenAPI',
    description:
      'O documento OpenAPI desta instalação, o mesmo que a referência em `/documentation` lê. Restrito a MASTER; para os demais a rota responde 404, para não confirmar que o documento existe.',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.open('Sucesso'),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(500, ['SERVER_ERROR'], {
        description: 'Erro interno do servidor.',
      }),
    },
  },

  'GET /pages/{slug}': {
    tags: ['Páginas'],
    summary: 'Detalhar página',
    description: 'Retorna uma página específica pelo slug para renderização',
    security: [{ cookieAuth: [] }],
    params: WorkspacePageShowValidator,
    response: {
      200: OpenApiResponse.detail('workspace/pages/show'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['PAGE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Página não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_PAGE_SHOW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /permissions': {
    tags: ['Permissões'],
    summary: 'Listar permissões',
    description:
      'Retorna a lista de todas as permissões disponíveis no sistema',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection('administrator/permissions/list'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_PERMISSION_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /plugins/cascade-dropdown/source/{slug}/target/{targetTableSlug}/fields/{fieldId}/child-options':
    {
      tags: ['Dropdown em Cascata'],
      summary: 'Listar opções do campo dependente (filho)',
      description:
        'Lista as opções do campo filho do dropdown em cascata, filtradas pelo valor do pai.',
      security: [{ cookieAuth: [] }],
      params: CascadeDropdownChildOptionsValidator.shape.params,
      querystring: CascadeDropdownChildOptionsValidator.shape.query,
      response: {
        200: {
          type: 'object',
          properties: { data: { type: 'array', items: {} }, meta: {} },
          additionalProperties: true,
        },
        400: OpenApiResponse.buildErrorResponse(
          400,
          [
            'INVALID_ID',
            'INVALID_PARAMETERS',
            'SOURCE_TABLE_MISMATCH',
            'TABLE_REQUIRED',
          ],
          {
            description:
              'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela fonte incompatível.',
          },
        ),
        401: OpenApiResponse.buildErrorResponse(
          401,
          ['AUTHENTICATION_REQUIRED'],
          { description: 'Não autorizado - Autenticação necessária.' },
        ),
        403: OpenApiResponse.buildErrorResponse(
          403,
          [
            'FORBIDDEN',
            'INSUFFICIENT_PERMISSIONS',
            'NOT_A_WORKSPACE_MEMBER',
            'SESSION_SCOPE_FORBIDDEN',
            'USER_NOT_ACTIVE',
          ],
          {
            description:
              'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
          },
        ),
        404: OpenApiResponse.buildErrorResponse(
          404,
          ['EXTENSION_NOT_ACTIVE', 'SOURCE_TABLE_NOT_FOUND', 'TABLE_NOT_FOUND'],
          {
            description:
              'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa · Tabela fonte não encontrada.',
          },
        ),
        422: OpenApiResponse.buildErrorResponse(
          422,
          ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
          {
            description:
              'Payload recusado pela validação. Requisição inválida.',
          },
        ),
        500: OpenApiResponse.buildErrorResponse(
          500,
          ['CASCADE_DROPDOWN_CHILD_OPTIONS_ERROR', 'SERVER_ERROR'],
          { description: 'Erro interno do servidor.' },
        ),
      },
    },

  'GET /plugins/cascade-dropdown/source/{slug}/target/{targetTableSlug}/fields/{fieldId}/parent-options':
    {
      tags: ['Dropdown em Cascata'],
      summary: 'Listar opções do campo controlador (pai)',
      description: 'Lista as opções do campo pai do dropdown em cascata.',
      security: [{ cookieAuth: [] }],
      params: CascadeDropdownParentOptionsValidator.shape.params,
      querystring: CascadeDropdownParentOptionsValidator.shape.query,
      response: {
        200: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              value: { type: 'string' },
              label: { type: 'string' },
            },
            additionalProperties: true,
          },
        },
        400: OpenApiResponse.buildErrorResponse(
          400,
          [
            'INVALID_ID',
            'INVALID_PARAMETERS',
            'RELATIONSHIP_SELF_LINK',
            'ROW_VALUE_REQUIRED',
            'ROW_VALUE_TYPE_MISMATCH',
            'SOURCE_TABLE_MISMATCH',
            'TABLE_REQUIRED',
          ],
          {
            description:
              'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela fonte incompatível · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
          },
        ),
        401: OpenApiResponse.buildErrorResponse(
          401,
          ['AUTHENTICATION_REQUIRED'],
          { description: 'Não autorizado - Autenticação necessária.' },
        ),
        403: OpenApiResponse.buildErrorResponse(
          403,
          [
            'FORBIDDEN',
            'INSUFFICIENT_PERMISSIONS',
            'NOT_A_WORKSPACE_MEMBER',
            'SESSION_SCOPE_FORBIDDEN',
            'USER_NOT_ACTIVE',
          ],
          {
            description:
              'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
          },
        ),
        404: OpenApiResponse.buildErrorResponse(
          404,
          ['EXTENSION_NOT_ACTIVE', 'SOURCE_TABLE_NOT_FOUND', 'TABLE_NOT_FOUND'],
          {
            description:
              'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa · Tabela fonte não encontrada.',
          },
        ),
        409: OpenApiResponse.buildErrorResponse(
          409,
          [
            'FIELD_TYPE_CHANGE_INCOMPATIBLE',
            'RELATIONSHIP_LINK_DUPLICATE',
            'RELATIONSHIP_RESTRICT',
            'RELATIONSHIP_SOURCE_LIMIT',
            'RELATIONSHIP_SOURCE_MAX',
            'RELATIONSHIP_TARGET_LIMIT',
            'RELATIONSHIP_TARGET_MAX',
            'ROW_UNIQUE_VIOLATION',
          ],
          {
            description:
              'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
          },
        ),
        422: OpenApiResponse.buildErrorResponse(
          422,
          ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
          {
            description:
              'Payload recusado pela validação. Requisição inválida.',
          },
        ),
        500: OpenApiResponse.buildErrorResponse(
          500,
          ['CASCADE_DROPDOWN_PARENT_OPTIONS_ERROR', 'SERVER_ERROR'],
          { description: 'Erro interno do servidor.' },
        ),
        501: OpenApiResponse.buildErrorResponse(
          501,
          ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
          { description: 'Falha.' },
        ),
      },
    },

  'GET /plugins/cascade-dropdown/tables/{slug}/fields/{fieldId}/config': {
    tags: ['Dropdown em Cascata'],
    summary: 'Obter configuração do dropdown em cascata',
    description:
      'Busca a configuração do dropdown em cascata de um campo de relacionamento.',
    security: [{ cookieAuth: [] }],
    params: CascadeDropdownShowConfigValidator,
    response: {
      200: OpenApiResponse.detail('forms/plugins/cascade-dropdown/config/show'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['CASCADE_DROPDOWN_GET_CONFIG_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /plugins/conditional-fields/tables/{slug}/config': {
    tags: ['Plugins'],
    summary: 'Busca a configuração de campos condicionais da tabela.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          tableId: { type: 'string' },
          tableSlug: { type: 'string' },
          rules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                sourceFieldId: { type: 'string' },
                sourceFieldSlug: { type: 'string' },
                sourceValue: { type: 'string' },
                showFieldIds: { type: 'array', items: { type: 'string' } },
                hideFieldIds: { type: 'array', items: { type: 'string' } },
              },
              additionalProperties: true,
            },
          },
          createdAt: {},
          updatedAt: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['CONDITIONAL_FIELDS_GET_CONFIG_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /plugins/conditional-fields/tables/{slug}/runtime': {
    tags: ['Plugins'],
    summary:
      'Busca a configuração de campos condicionais para uso no formulário.',
    security: [{ cookieAuth: [] }, {}],
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          tableId: { type: 'string' },
          tableSlug: { type: 'string' },
          rules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                sourceFieldId: { type: 'string' },
                sourceFieldSlug: { type: 'string' },
                sourceValue: { type: 'string' },
                showFieldIds: { type: 'array', items: { type: 'string' } },
                hideFieldIds: { type: 'array', items: { type: 'string' } },
              },
              additionalProperties: true,
            },
          },
          createdAt: {},
          updatedAt: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['CONDITIONAL_FIELDS_RUNTIME_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /profile': {
    tags: ['Perfil'],
    summary: 'Detalhar perfil',
    description:
      'Retorna o perfil do usuário do token, com grupo e capacidades',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: {
          capabilities: { type: 'array', items: { type: 'string' } },
          groupIds: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_PROFILE_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /setting': {
    tags: ['Configurações'],
    summary: 'Detalhar configuração',
    description:
      'Retorna todas as configurações do sistema incluindo locale, upload de arquivos e paginação',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_SETTING_SHOW_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao buscar configurações.',
        },
      ),
    },
  },

  'GET /setting/public': {
    tags: ['Configurações'],
    summary: 'Buscar configurações públicas do sistema',
    description:
      'Retorna apenas o subconjunto de configurações seguro para visitantes não autenticados (branding, logos, flags de setup e IA). Usado pelo SSR do frontend.',
    response: {
      200: {
        type: 'object',
        properties: {
          SYSTEM_NAME: { type: 'string' },
          SYSTEM_DESCRIPTION: { type: 'string' },
          LOGO_SMALL_URL: { type: 'string', nullable: true },
          LOGO_LARGE_URL: { type: 'string', nullable: true },
          LOGO_SMALL_DARK_URL: { type: 'string', nullable: true },
          LOGO_LARGE_DARK_URL: { type: 'string', nullable: true },
          LOGIN_BACKGROUND_URL: { type: 'string', nullable: true },
          AI_ASSISTANT_ENABLED: { type: 'boolean' },
          CHAT_HISTORY_ENABLED: { type: 'boolean' },
          SETUP_COMPLETED: { type: 'boolean' },
          SETUP_CURRENT_STEP: { type: 'string', nullable: true },
          TEMPLATE: { type: 'string' },
          TEMPLATE_VERSION: { type: 'string' },
          TEMPLATE_PRIMARY_COLOR: { type: 'string', nullable: true },
          TEMPLATE_RADIUS: { type: 'string', nullable: true },
          TEMPLATE_FONT_SANS: { type: 'string', nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PUBLIC_SETTING_SHOW_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao buscar configurações.',
        },
      ),
    },
  },

  'GET /setup/status': {
    tags: ['Configuração Inicial'],
    summary: 'Verificar status do setup wizard',
    description:
      'Retorna se o setup foi concluído, a etapa atual e se já existe um administrador master',
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: { type: 'string', nullable: true },
          hasAdmin: { type: 'boolean' },
          steps: {},
          availableDataDrivers: { type: 'array', items: {} },
          dataDriver: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_STATUS_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao verificar status do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /storage/migration/status': {
    tags: ['Migração de Armazenamento'],
    summary: 'Status atual da migração de arquivos',
    description:
      'Retorna a quantidade de arquivos por driver, status de migração por arquivo e se um job está em andamento. Restrito ao usuário MASTER.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { data: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_STORAGE_MIGRATION_STATUS_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível ler o status da migração.',
        },
      ),
    },
  },

  'GET /tables/exports/csv': {
    tags: ['Tabelas'],
    summary: 'Exportar tabelas em CSV',
    description:
      'Gera um arquivo CSV com a metadata de todas as tabelas que casam com os filtros aplicados. Restrito a quem tem acesso privilegiado às tabelas. Cap de 500.000 linhas por export.',
    security: [{ cookieAuth: [] }],
    querystring: WorkspaceTableExportCsvValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_EXPORT_CSV_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/imports/{importId}': {
    tags: ['Tabelas'],
    summary: 'Progresso da importação',
    description:
      'Estado atual da sessão de importação. É o par do Socket.IO, não um substituto: o socket serve a aba aberta, e esta rota serve quem fechou o navegador no meio e voltou, além do estado inicial da própria tela antes do primeiro evento.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableImportStatusValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          importId: { type: 'string' },
          status: {},
          step: {},
          processed: { type: 'number' },
          total: { type: 'number' },
          errors: { type: 'number' },
          tableSlug: { type: 'string', nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FILE_IMPORT_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Importação não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_IMPORT_STATUS_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/imports/{importId}/errors/csv': {
    tags: ['Tabelas'],
    summary: 'Relatório das linhas que não importaram',
    description:
      'CSV com número da linha, campo, valor e motivo de cada linha recusada. Uma linha inválida não aborta a importação — ela entra aqui e o restante segue.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableImportErrorsCsvValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FILE_IMPORT_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Importação não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_IMPORT_ERRORS_CSV_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/paginated': {
    tags: ['Tabelas'],
    summary: 'Listar tabelas com paginação',
    description:
      'Retorna uma lista paginada de tabelas com busca, filtros e ordenação opcionais. Apenas tabelas do tipo TABLE são retornadas.',
    security: [{ cookieAuth: [] }],
    querystring: WorkspaceTablePaginateValidator,
    response: {
      200: OpenApiResponse.paginated('workspace/tables/paginate'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_PAGINATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/{slug}': {
    tags: ['Tabelas'],
    summary: 'Detalhar tabela',
    description:
      'Retorna uma tabela pelo slug com campos e administradores populados. Autenticação opcional: tabelas públicas podem ser acessadas por visitantes.',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceTableShowValidator,
    response: {
      200: {
        type: 'object',
        properties: { owner: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_SHOW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/ai-access': {
    tags: ['Tabelas'],
    summary: 'Listar as proprias credenciais de agente do quadro',
    description:
      'Lista as credenciais que **quem chama** gerou para este quadro, com prefixo, validade, ultimo uso e revogacao. O segredo nao aparece aqui — ele existiu uma vez, na criacao. Credencial de outra pessoa nao e listada.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceAiAccessListValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _id: { type: 'string' },
                label: { type: 'string' },
                tokenPrefix: { type: 'string' },
                expiresAt: {},
                revokedAt: {},
                lastUsedAt: {},
                usageCount: { type: 'number' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_AI_ACCESS_LIST_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível listar as credenciais.',
        },
      ),
    },
  },

  'GET /tables/{slug}/fields/{_id}': {
    tags: ['Campos'],
    summary: 'Detalhar campo',
    description:
      'Recupera um campo específico de uma tabela pelo seu ID. Retorna a configuração completa e os metadados do campo.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldShowValidator,
    response: {
      200: OpenApiResponse.detail('workspace/fields/show'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_SHOW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/{slug}/forum/mentions/unread': {
    tags: ['Tabelas'],
    summary: 'Conta as menções não lidas do usuário no fórum, por canal',
    description:
      'Devolve, para cada canal (registro) de uma tabela com estilo FORUM que o usuário enxerga, quantas mensagens o mencionam e ainda não foram marcadas como lidas. Só números do próprio usuário: o conteúdo das mensagens não sai, mesmo quando o grupo de mensagens é oculto na listagem.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowForumMentionsValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          channels: {
            type: 'object',
            additionalProperties: { type: 'number' },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FORUM_MENTIONS_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/groups/{groupSlug}/fields': {
    tags: ['Campos de Grupo'],
    summary: 'Listar campos do grupo',
    description: 'Lista todos os campos dentro de um FIELD_GROUP.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldGroupListValidator,
    response: {
      200: OpenApiResponse.collection('workspace/field-groups/list'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_GROUP_LIST_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/{slug}/groups/{groupSlug}/fields/{fieldId}': {
    tags: ['Campos de Grupo'],
    summary: 'Detalhar campo do grupo',
    description: 'Recupera um campo específico por ID de um FIELD_GROUP.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldGroupShowValidator,
    response: {
      200: OpenApiResponse.detail('workspace/field-groups/show'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Campo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_GROUP_SHOW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/{slug}/relationships/{id}/links': {
    tags: ['Relacionamentos'],
    summary: 'Listar vínculos por lado',
    description:
      'Lista paginada dos vínculos de um registro num lado (source/target). Alimenta a tabela interna de gestão do detalhe.',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceRelationshipListBySideValidator.shape.params,
    querystring: WorkspaceRelationshipListBySideValidator.shape.query,
    response: {
      200: {
        type: 'object',
        properties: { data: { type: 'array', items: {} }, meta: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'RELATIONSHIP_SIDE_MISMATCH',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · O lado informado não corresponde à tabela da rota · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['RELATIONSHIP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Relacionamento não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_LIST_BY_SIDE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/by-slug/{rowSlug}': {
    tags: ['Registros'],
    summary: 'Detalhar registro por slug',
    description:
      'Resolve um registro pelo slug amigável (sharedRowSlug) e retorna o JSON do registro. A navegação (abrir /tables/:slug/row?_id=...) fica a cargo do frontend.',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceRowShowBySlugValidator,
    response: {
      200: OpenApiResponse.detail('workspace/rows/show-by-slug'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
          'TABLE_SLUG_FIELD_NOT_CONFIGURED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela não configurada para slugs · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_SHOW_BY_SLUG_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/exports/csv': {
    tags: ['Registros'],
    summary: 'Exportar registros em CSV',
    description:
      'Gera um arquivo CSV (download attachment) com os registros que casam com os filtros aplicados. Exige EXPORT_ROW_CSV e VIEW_ROW na tabela. Cap de 500.000 linhas por export. Colunas dinâmicas baseadas nos campos não-nativos da tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowExportCsvValidator.shape.params,
    querystring: WorkspaceRowExportCsvValidator.shape.query,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FILTER_TOO_MANY_VALUES',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `EXPORT_ROW_CSV` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_EXPORT_CSV_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/favorites': {
    tags: ['Registros'],
    summary: 'Listar ids favoritos',
    description:
      'Os ids dos registros que quem está logado marcou como favoritos nesta tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowFavoritesValidator,
    response: {
      200: {
        type: 'object',
        properties: { ids: { type: 'array', items: { type: 'string' } } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FAVORITES_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/imports/csv/template': {
    tags: ['Registros'],
    summary: 'Baixa template CSV para importação de registros',
    description:
      'Retorna arquivo CSV com o cabeçalho (nomes dos campos importáveis) e uma linha de exemplo no formato que cada coluna espera. Use para preparar o arquivo de importação. Exige IMPORT_ROW_CSV e CREATE_ROW na tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowImportCsvTemplateValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `IMPORT_ROW_CSV` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_IMPORT_CSV_TEMPLATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/imports/csv/{jobId}': {
    tags: ['Registros'],
    summary: 'Situação de uma importação de CSV',
    description:
      'Devolve `processing` enquanto o job roda e, ao fim, o mesmo evento final do socket `/csv-import` (importadas, ignoradas e o motivo de cada linha ignorada). Fallback por polling para quando o socket não entrega. Só quem disparou o import consulta.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowImportCsvStatusValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['processing', 'completed', 'error'],
          },
          result: { type: 'object', additionalProperties: {}, nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `IMPORT_ROW_CSV` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['CSV_IMPORT_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Importação não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['VALIDATION_ERROR'], {
        description: 'Payload recusado pela validação. Requisição inválida.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_IMPORT_CSV_STATUS_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/imports/files/{batchId}': {
    tags: ['Registros'],
    summary: 'Estado de um lote de arquivos',
    description:
      'Contadores, situação e a lista de arquivos que falharam. Serve a primeira pintura da tela e quem recarregou a página; a aba aberta acompanha pelo socket.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFileBatchStatusValidator,
    response: {
      200: OpenApiResponse.detail('workspace/file-batches/status'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_FILE_BATCH_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Lote não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_BATCH_STATUS_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/paginated': {
    tags: ['Registros'],
    summary: 'Listar registros com paginação',
    description:
      'Retorna uma lista paginada de registros de uma tabela com busca opcional e filtragem dinâmica',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceRowPaginateValidator.shape.params,
    querystring: WorkspaceRowPaginateValidator.shape.query,
    response: {
      200: OpenApiResponse.paginated('workspace/rows/paginate'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FILTER_TOO_MANY_VALUES',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_PAGINATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/preview': {
    tags: ['Registros'],
    summary: 'Título do registro para o preview do link compartilhado',
    description:
      'Devolve só o título do registro (campo de título da tabela) e o nome da tabela, sem a guarda de visibilidade: é o que o crawler anônimo do preview (WhatsApp, Slack) lê. Aponte o registro por `_id` ou por `rowSlug`.',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceRowPreviewValidator.shape.params,
    querystring: WorkspaceRowPreviewValidator.shape.query,
    response: {
      200: {
        type: 'object',
        properties: {
          title: { type: 'string', nullable: true },
          table: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_PREVIEW_TARGET_REQUIRED',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
        ],
        {
          description:
            'Requisição inválida. Informe o registro por _id ou por slug · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROW_NOT_FOUND'], {
        description: 'Recurso não encontrado. Registro não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_PREVIEW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/{_id}': {
    tags: ['Registros'],
    summary: 'Detalhar registro',
    description:
      'Retorna um registro específico pelo seu ID em uma tabela com todos os relacionamentos populados. Autenticação é opcional para tabelas públicas/abertas.',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceRowShowValidator,
    response: {
      200: OpenApiResponse.detail('workspace/rows/show'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_SHOW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/{_id}/files/{fieldId}/versions': {
    tags: ['Registros'],
    summary: 'Versões do arquivo',
    description:
      'O arquivo atual de um campo FILE do registro e as versões que ele substituiu, da mais nova à mais antiga, com quem enviou cada troca.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowFileVersionsValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          current: { type: 'array', items: {} },
          versions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _id: { type: 'string' },
                createdAt: {},
                storage: {},
                author: {
                  type: 'object',
                  properties: {
                    _id: { type: 'string' },
                    name: { type: 'string' },
                  },
                  additionalProperties: true,
                  nullable: true,
                },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado · Campo de arquivo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FILE_VERSIONS_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/{_id}/history': {
    tags: ['Registros'],
    summary: 'Histórico do registro',
    description:
      'As mudanças do registro registradas na auditoria (criação, edição, lixeira, restauração), da mais nova à mais antiga, até 100. Quem não vê o registro recebe 404.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowHistoryValidator,
    response: {
      200: {
        type: 'object',
        properties: { data: { type: 'array', items: {} } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_HISTORY_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/{_id}/mention-candidates': {
    tags: ['Registros'],
    summary: 'Quem pode ser mencionado no registro',
    description:
      'Os membros ativos do ambiente que leem a tabela e este registro (VIEW_ROW e guarda de linha), só com `_id` e `name`, buscando pelo nome. É a mesma regra da notificação de menção; o seletor `@` do Kanban usa esta rota no lugar de `/users/lookup`.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowMentionCandidatesValidator.shape.params,
    querystring: WorkspaceRowMentionCandidatesValidator.shape.query,
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: { _id: { type: 'string' }, name: { type: 'string' } },
              additionalProperties: true,
            },
          },
          meta: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_MENTION_CANDIDATES_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}': {
    tags: ['Registros de Grupo'],
    summary: 'Listar itens do grupo',
    description:
      'Lista todos os itens (subdocumentos) não excluídos de um campo FIELD_GROUP dentro de uma row. Campos de senha são mascarados.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupListValidator,
    response: {
      200: OpenApiResponse.collection('workspace/row-groups/list'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_LIST_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/exports/csv': {
    tags: ['Registros de Grupo'],
    summary: 'Exportar itens do grupo em CSV',
    description:
      'Gera um arquivo CSV com os itens de um campo FIELD_GROUP de uma row. Exige EXPORT_ROW_CSV e VIEW_ROW na tabela. Cap de 500.000 linhas.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupExportCsvValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `EXPORT_ROW_CSV` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_EXPORT_CSV_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/paginated': {
    tags: ['Registros de Grupo'],
    summary: 'Listar itens do grupo com paginação',
    description:
      'Retorna uma lista paginada dos itens (subdocumentos) não excluídos de um campo FIELD_GROUP dentro de uma row. Campos de senha são mascarados.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupPaginateValidator.shape.params,
    querystring: WorkspaceRowGroupPaginateValidator.shape.query,
    response: {
      200: OpenApiResponse.paginated('workspace/row-groups/paginate'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_PAGINATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}': {
    tags: ['Registros de Grupo'],
    summary: 'Detalhar item do grupo',
    description:
      'Retorna um item (subdocumento) específico pelo seu ID dentro de um campo FIELD_GROUP. Campos de senha são mascarados.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupShowValidator,
    response: {
      200: OpenApiResponse.detail('workspace/row-groups/show'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'GROUP_NOT_FOUND',
          'ITEM_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado · Item não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_SHOW_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /templates': {
    tags: ['Templates'],
    summary: 'Listar templates',
    description:
      'Catálogo de templates lido da pasta TEMPLATES_DIR no boot: id, nome, versão, autor, miniatura, o que cada um permite ajustar e as fontes aceitas. Exige a capacidade MANAGE_SETTINGS.',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection('administrator/templates/list'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_SETTINGS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_TEMPLATE_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao ler os templates.' },
      ),
    },
  },

  'GET /templates/{id}/fonts/{file}': {
    tags: ['Templates'],
    summary: 'Fonte do template',
    description:
      'Pública. Só serve arquivo declarado em fonts no manifesto do template; qualquer outro nome é 404.',
    params: PublicTemplateFontValidator.shape.params,
    response: {
      200: {
        type: 'object',
        properties: { path: { type: 'string' }, mime: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      404: OpenApiResponse.buildErrorResponse(404, ['TEMPLATE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Template não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PUBLIC_TEMPLATE_FONT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao ler os templates.' },
      ),
    },
  },

  'GET /templates/{id}/preview': {
    tags: ['Templates'],
    summary: 'Miniatura do template',
    description:
      'Pública. Devolve a miniatura declarada em preview no manifesto do template.',
    params: PublicTemplatePreviewValidator.shape.params,
    response: {
      200: {
        type: 'object',
        properties: { path: { type: 'string' }, mime: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      404: OpenApiResponse.buildErrorResponse(404, ['TEMPLATE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Template não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PUBLIC_TEMPLATE_PREVIEW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao ler os templates.' },
      ),
    },
  },

  'GET /templates/{id}/theme.css': {
    tags: ['Templates'],
    summary: 'Folha de estilo do template',
    description:
      'Pública: o login também é tematizado. Devolve o theme.css validado no boot, com as fontes reescritas para esta API. A URL leva ?v=<versão>, então o cache é imutável por um ano.',
    params: PublicTemplateStylesheetValidator.shape.params,
    querystring: PublicTemplateStylesheetValidator.shape.query,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      404: OpenApiResponse.buildErrorResponse(404, ['TEMPLATE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Template não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PUBLIC_TEMPLATE_STYLESHEET_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao ler os templates.' },
      ),
    },
  },

  'GET /tools/bpm-modeler': {
    tags: ['Tools'],
    summary: 'Listar processos BPM',
    description: 'Lista paginada dos processos, sem o XML de cada um.',
    security: [{ cookieAuth: [] }],
    querystring: BpmProcessListValidator,
    response: {
      200: OpenApiResponse.paginated('core/tools/bpm-modeler/processes/list'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao listar processos.' },
      ),
    },
  },

  'GET /tools/bpm-modeler/{_id}': {
    tags: ['Tools'],
    summary: 'Detalhar processo BPM',
    description: 'Título, XML e os elementos já mapeados.',
    security: [{ cookieAuth: [] }],
    params: BpmProcessShowValidator,
    response: {
      200: OpenApiResponse.detail('core/tools/bpm-modeler/processes/show'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao carregar processo.' },
      ),
    },
  },

  'GET /tools/doc-transcription/config': {
    tags: ['Transcrição de Documentos'],
    summary: 'Obter configuração da transcrição de documentos',
    description:
      'Retorna a configuração singleton (URL/credencial/modelo da API externa e tipos de documento). Restrito a MASTER e ADMINISTRATOR.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: {
          apiUrl: { type: 'string', nullable: true },
          model: { type: 'string', nullable: true },
          documentTypes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                description: { type: 'string', nullable: true },
                responseFields: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      key: { type: 'string' },
                      label: { type: 'string' },
                      type: {
                        type: 'string',
                        enum: ['string', 'date', 'number', 'boolean'],
                      },
                    },
                    additionalProperties: true,
                  },
                },
              },
              additionalProperties: true,
            },
          },
          apiKeyConfigured: { type: 'boolean' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['DOC_TRANSCRIPTION_GET_CONFIG_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tools/generate-test-data/status/{jobId}': {
    tags: ['Tools'],
    summary: 'Status da geração de dados de teste',
    description:
      'Retorna o progresso (percentual) e o status atual de um job de geração de registros.',
    security: [{ cookieAuth: [] }],
    params: GenerateTestDataStatusValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          status: {},
          processed: { type: 'number' },
          total: { type: 'number' },
          percentage: { type: 'number' },
          error: { type: 'string', nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
        ],
        {
          description:
            'Requisição inválida. Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_TEST_DATA_GENERATOR`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'JOB_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Job de geração de dados não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['GENERATE_TEST_DATA_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'GET /tools/installation-import/connections': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Listar as conexões de origem salvas',
    description:
      'Conexões são globais na instalação, não por ambiente: a mesma origem costuma alimentar vários workspaces.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _id: { type: 'string' },
                name: { type: 'string' },
                systemDatabase: { type: 'string' },
                dataDatabase: { type: 'string', nullable: true },
                capabilities: {
                  type: 'object',
                  properties: {
                    hasWorkspaces: { type: 'boolean' },
                    hasSeparateDataDatabase: { type: 'boolean' },
                    hasNewPermissions: { type: 'boolean' },
                    hasRelationshipDefinitions: { type: 'boolean' },
                    migrationMarkers: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    hasPostgresData: { type: 'boolean' },
                  },
                  additionalProperties: true,
                  nullable: true,
                },
                lastTestedAt: { type: 'string', nullable: true },
                createdAt: { type: 'string' },
                updatedAt: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_CONNECTION_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tools/installation-import/connections/{id}/tables': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Listar as tabelas da instalação de origem',
    description:
      'Cabeçalho de cada tabela, com número de campos e contagem real de registros na coleção dinâmica.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportConnectionTablesValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                slug: { type: 'string' },
                description: { type: 'string', nullable: true },
                collection: { type: 'string' },
                fieldCount: { type: 'number' },
                rowCount: { type: 'number' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['IMPORT_INTROSPECTION_FAILED', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. Não foi possível ler as tabelas da instalação de origem.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_CONNECTION_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Conexão de origem não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_SOURCE_TABLES_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tools/installation-import/connections/{id}/tables/{table}': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Introspecção detalhada de uma tabela da origem',
    description:
      'Campos normalizados para o IR (independente da versão da origem), com as opções dos campos de seleção e uma amostra de valores reais dos primeiros registros. Campos que não podem ser importados nesta versão vêm com o motivo em `unsupported`.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportConnectionTableValidator.shape.params,
    querystring: InstallationImportConnectionTableValidator.shape.query,
    response: {
      200: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          slug: { type: 'string' },
          description: { type: 'string', nullable: true },
          collection: { type: 'string' },
          fieldCount: { type: 'number' },
          rowCount: { type: 'number' },
          fields: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                slug: { type: 'string' },
                type: { type: 'string' },
                format: { type: 'string', nullable: true },
                multiple: { type: 'boolean' },
                required: { type: 'boolean' },
                native: { type: 'boolean' },
                options: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      label: { type: 'string' },
                    },
                    additionalProperties: true,
                  },
                  nullable: true,
                },
                relationTargetSlug: { type: 'string', nullable: true },
                unsupported: {
                  type: 'string',
                  enum: [
                    'RELATIONSHIP_OUT_OF_SCOPE',
                    'FILE_OUT_OF_SCOPE',
                    'FIELD_GROUP_OUT_OF_SCOPE',
                    'NATIVE_FIELD',
                    'DISPLAY_ONLY',
                  ],
                  nullable: true,
                },
              },
              additionalProperties: true,
            },
          },
          samples: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                slug: { type: 'string' },
                values: { type: 'array', items: {} },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['IMPORT_INTROSPECTION_FAILED', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. Não foi possível ler a tabela da instalação de origem.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'IMPORT_CONNECTION_NOT_FOUND',
          'IMPORT_SOURCE_TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Conexão de origem não encontrada · Tabela não encontrada na instalação de origem.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_SOURCE_TABLE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tools/installation-import/jobs/{id}': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Status, progresso e log de erros do job',
    description:
      'Rota de polling: devolve fase, progresso e uma prévia das falhas. O log completo fica em `/report`.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportJobShowValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          planId: { type: 'string' },
          status: { type: 'string' },
          phase: { type: 'string' },
          currentTable: { type: 'string', nullable: true },
          processed: { type: 'number' },
          total: { type: 'number' },
          imported: { type: 'number' },
          tablesCreated: { type: 'array', items: { type: 'string' } },
          fieldsCreated: { type: 'array', items: { type: 'string' } },
          errorCount: { type: 'number' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                table: { type: 'string' },
                sourceId: { type: 'string', nullable: true },
                field: { type: 'string', nullable: true },
                message: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          startedAt: { type: 'string', nullable: true },
          finishedAt: { type: 'string', nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_JOB_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Job de importação não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_JOB_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tools/installation-import/jobs/{id}/report': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Relatório das linhas que falharam',
    description:
      'Uma entrada por falha, com a tabela, o `_id` do registro na origem, o campo e o motivo no idioma da conta de quem rodou a importação. É o que permite corrigir a origem e reimportar: a reimportação atualiza a linha, não duplica.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportJobFailuresValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          status: { type: 'string' },
          errorCount: { type: 'number' },
          truncated: { type: 'boolean' },
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                table: { type: 'string' },
                sourceId: { type: 'string', nullable: true },
                field: { type: 'string', nullable: true },
                message: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_JOB_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Job de importação não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_JOB_REPORT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /tools/installation-import/plans/{id}': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Ler um plano de migração',
    security: [{ cookieAuth: [] }],
    params: InstallationImportPlanShowValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          sourceConnectionId: { type: 'string' },
          mode: { type: 'string', enum: ['merge'] },
          errorThreshold: { type: 'number' },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                source: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    slug: { type: 'string' },
                    collection: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                target: {
                  anyOf: [
                    {
                      type: 'object',
                      properties: { id: { type: 'string' } },
                      additionalProperties: true,
                    },
                    {
                      type: 'object',
                      properties: {
                        create: { type: 'boolean' },
                        name: { type: 'string' },
                      },
                      additionalProperties: true,
                    },
                  ],
                },
                scope: {
                  type: 'string',
                  enum: ['table', 'table+fields', 'full'],
                },
                fields: {
                  type: 'array',
                  items: {
                    anyOf: [
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['map'] },
                          target: { type: 'string' },
                          transform: {
                            type: 'object',
                            properties: {
                              dateFormat: {
                                type: 'string',
                                enum: [
                                  'DD/MM/YYYY',
                                  'MM/DD/YYYY',
                                  'YYYY-MM-DD',
                                ],
                              },
                              trim: { type: 'boolean' },
                            },
                            additionalProperties: true,
                          },
                        },
                        additionalProperties: true,
                      },
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['create'] },
                          as: {
                            type: 'object',
                            properties: {
                              name: { type: 'string' },
                              slug: { type: 'string' },
                              type: { type: 'string' },
                              format: {},
                              multiple: { type: 'boolean' },
                              required: { type: 'boolean' },
                              dropdown: {},
                            },
                            additionalProperties: true,
                          },
                        },
                        additionalProperties: true,
                      },
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['ignore'] },
                        },
                        additionalProperties: true,
                      },
                    ],
                  },
                },
                valueMaps: {
                  type: 'object',
                  additionalProperties: {
                    type: 'object',
                    additionalProperties: { type: 'string', nullable: true },
                  },
                },
                filter: { type: 'string', nullable: true },
              },
              additionalProperties: true,
            },
          },
          _id: { type: 'string' },
          targetWorkspace: { type: 'string', nullable: true },
          suggestions: {
            type: 'object',
            additionalProperties: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  source: { type: 'string' },
                  target: { type: 'string', nullable: true },
                  confidence: { type: 'number' },
                  strategy: {
                    type: 'string',
                    enum: [
                      'exact-slug',
                      'normalized-name',
                      'similarity',
                      'unmapped',
                    ],
                  },
                  compat: { type: 'string', enum: ['ok', 'warning', 'error'] },
                  reason: { type: 'string', nullable: true },
                },
                additionalProperties: true,
              },
            },
          },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_PLAN_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Plano não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_PLAN_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /user-group': {
    tags: ['Grupos de Usuários'],
    summary: 'Listar grupos',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection('administrator/user-groups/list'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /user-group/exports/csv': {
    tags: ['Grupos de Usuários'],
    summary: 'Exportar grupos em CSV',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorUserGroupExportCsvValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_EXPORT_CSV_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /user-group/paginated': {
    tags: ['Grupos de Usuários'],
    summary: 'Listar grupos com paginação',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorUserGroupPaginateValidator,
    response: {
      200: OpenApiResponse.paginated('administrator/user-groups/paginate'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_PAGINATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /user-group/{_id}': {
    tags: ['Grupos de Usuários'],
    summary: 'Detalhar grupo',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserGroupShowValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_GROUP_NOT_FOUND'], {
        description:
          'Recurso não encontrado. Grupo de usuários não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /user-metadata-groups': {
    tags: ['Metadados do Usuário'],
    summary: 'Listar grupos de metadados',
    description:
      'Returns the active groups with their fields, by position. Any authenticated user reads the definition: the profile needs to render the fields.',
    security: [{ cookieAuth: [] }],
    response: {
      200: OpenApiResponse.collection(
        'administrator/user-metadata-groups/list',
      ),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_METADATA_GROUP_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /user-metadata-groups/{_id}': {
    tags: ['Metadados do Usuário'],
    summary: 'Detalhar grupo de metadados',
    description:
      'Returns an active group with its fields. Any authenticated user.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserMetadataGroupShowValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_METADATA_GROUP_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /users/exports/csv': {
    tags: ['Usuários'],
    summary: 'Exportar usuários em CSV',
    description:
      'Exporta os usuários que casam com o filtro em CSV. Exige a capacidade MANAGE_USERS.',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorUserExportCsvValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_EXPORT_CSV_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /users/lookup': {
    tags: ['Usuários'],
    summary: 'Busca usuários para os seletores (fórum, menção, campo usuário)',
    description:
      'Lista os membros ativos do ambiente corrente, só com `_id` e `name`, buscando pelo nome. Sem ambiente a lista é vazia. É a rota dos seletores de usuário: a listagem completa (`/users/paginated`) exige MANAGE_USERS.',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorUserLookupValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: { _id: { type: 'string' }, name: { type: 'string' } },
              additionalProperties: true,
            },
          },
          meta: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_LOOKUP_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /users/lookup/{_id}': {
    tags: ['Usuários'],
    summary: 'Nome de um usuário do ambiente (seletores)',
    description:
      'Devolve `_id` e `name` de um membro do ambiente corrente, para os seletores mostrarem quem já foi escolhido. Fora do ambiente responde 404.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserLookupShowValidator,
    response: {
      200: {
        type: 'object',
        properties: { _id: { type: 'string' }, name: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_LOOKUP_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /users/paginated': {
    tags: ['Usuários'],
    summary: 'Listar usuários com paginação',
    description:
      'Retorna uma lista paginada de usuários com funcionalidade de busca opcional',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorUserPaginateValidator,
    response: {
      200: OpenApiResponse.paginated('administrator/users/paginate'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_PAGINATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /users/{_id}': {
    tags: ['Usuários'],
    summary: 'Detalhar usuário',
    description:
      'Retorna um usuário específico pelo seu ID (senha excluída da resposta)',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserShowValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_SHOW_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'GET /version': {
    tags: ['Instância'],
    summary: 'Versao em execucao',
    description:
      'Commit e data do build que esta no ar. Publico e sem autenticacao: e a resposta para "qual versao esta rodando", que ate aqui nao existia — as imagens sao publicadas so como `:latest`, entao nem a tag diz. Nao ha segredo aqui; o SHA de um repositorio nao amplia superficie nenhuma, e sem ele um upgrade nao tem como ser conferido.',
    response: {
      200: {
        type: 'object',
        properties: {
          commit: { type: 'string', nullable: true },
          buildTime: { type: 'string', nullable: true },
          environment: { type: 'string' },
        },
        additionalProperties: true,
      },
      500: OpenApiResponse.buildErrorResponse(500, ['SERVER_ERROR'], {
        description: 'Erro interno do servidor.',
      }),
    },
  },

  'GET /workspaces': {
    tags: ['Workspaces'],
    summary: 'Listar ambientes',
    description:
      'Workspaces em que o usuário é membro. MASTER, como super admin da instalação, recebe todos, e com `?trashed=true` recebe a lixeira, o único caminho para restaurar.',
    security: [{ cookieAuth: [] }],
    querystring: AdministratorWorkspaceListValidator,
    response: {
      200: {
        type: 'object',
        properties: { data: { type: 'array', items: {} } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao listar workspaces.' },
      ),
    },
  },

  'GET /workspaces/{_id}/export': {
    tags: ['Workspaces'],
    summary: 'Exportar ambiente',
    description:
      'Empacota o ambiente em JSON: tabelas, campos, relacionamentos e menus, e com `?rows=true` também os registros. Arquivos não vão junto; o binário fica no storage do ambiente de origem.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceExportValidator.shape.params,
    querystring: AdministratorWorkspaceExportValidator.shape.query,
    response: {
      200: {
        type: 'object',
        properties: {
          workspace: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              slug: { type: 'string' },
              description: { type: 'string', nullable: true },
            },
            additionalProperties: true,
          },
          exportType: { type: 'string', enum: ['structure', 'full'] },
          exportedAt: { type: 'string' },
          package: { type: 'object', additionalProperties: {}, nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_TARGET_MISSING'],
        { description: 'Requisição inválida. Ambiente não informado.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_EXPORT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao exportar ambiente.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'GET /workspaces/{_id}/groups': {
    tags: ['Workspaces'],
    summary: 'Listar grupos do workspace',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceGroupListValidator,
    response: {
      200: {
        type: 'object',
        properties: { data: { type: 'array', items: {} } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_TARGET_MISSING'],
        { description: 'Requisição inválida. Ambiente não informado.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_GROUP_LIST_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao listar grupos do ambiente.',
        },
      ),
    },
  },

  'GET /workspaces/{_id}/members': {
    tags: ['Workspaces'],
    summary: 'Listar membros do workspace',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceMemberListValidator,
    response: {
      200: {
        type: 'object',
        properties: { data: { type: 'array', items: {} } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_TARGET_MISSING'],
        { description: 'Requisição inválida. Ambiente não informado.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_MEMBER_LIST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao listar membros.' },
      ),
    },
  },

  'PATCH /error-logs/{id}/resolve': {
    tags: ['Histórico de erros'],
    summary: 'Marcar registro de erro como resolvido',
    security: [{ cookieAuth: [] }],
    params: AdministratorErrorLogResolveValidator.shape.params,
    body: AdministratorErrorLogResolveValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { id: { type: 'string' }, resolved: { type: 'boolean' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ERROR_LOG_NOT_FOUND'], {
        description: 'Recurso não encontrado. Registro de erro não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_ERROR_LOG_RESOLVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /extensions/{_id}/bulk-table-settings': {
    tags: ['Extensões'],
    summary:
      'Configura as settings de múltiplas tabelas para um plugin row-access-guard',
    description:
      'Persiste tableSettings[tableId] para N tabelas e chama onTableBound em cada uma. Restrito a usuários com MANAGE_PLUGINS.',
    security: [{ cookieAuth: [] }],
    params:
      AdministratorExtensionBulkConfigureTableSettingsValidator.shape.params,
    body: AdministratorExtensionBulkConfigureTableSettingsValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          applied: { type: 'number' },
          skipped: { type: 'number' },
          errors: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'GUARD_NOT_REGISTERED',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_SCOPE_NOT_APPLICABLE',
        ],
        {
          description:
            'Requisição inválida. Configuração de tabelas só se aplica a plugins · Plugin row-access-guard não registrado · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_PLUGINS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_FOUND'], {
        description: 'Recurso não encontrado. Extensão não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'ADMINISTRATOR_EXTENSION_BULK_CONFIGURE_TABLE_SETTINGS_ERROR',
          'SERVER_ERROR',
        ],
        {
          description:
            'Erro interno do servidor. Erro ao configurar settings em lote.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /extensions/{_id}/table-scope': {
    tags: ['Extensões'],
    summary: 'Configura o escopo por tabela de uma extensão (plugin)',
    description:
      'Define se o plugin aparece em todas as tabelas (mode=all) ou apenas em um conjunto (mode=specific + tableIds). Exige a capacidade MANAGE_PLUGINS.',
    security: [{ cookieAuth: [] }],
    params: AdministratorExtensionConfigureTableScopeValidator.shape.params,
    body: AdministratorExtensionConfigureTableScopeValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_SCOPE_ALL_NOT_SUPPORTED',
          'TABLE_SCOPE_NOT_APPLICABLE',
        ],
        {
          description:
            'Requisição inválida. Escopo por tabela só se aplica a plugins · Este plugin precisa ser vinculado a tabelas específicas · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_PLUGINS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada · Alguma das tabelas do escopo não existe.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_EXTENSION_CONFIGURE_TABLE_SCOPE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao configurar escopo de tabelas.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /extensions/{_id}/toggle': {
    tags: ['Extensões'],
    summary: 'Ativa ou desativa uma extensão',
    description:
      'Alterna o flag enabled. Tentar habilitar uma extensão indisponível resulta em 400. Exige a capacidade MANAGE_TOOLS.',
    security: [{ cookieAuth: [] }],
    params: AdministratorExtensionToggleValidator.shape.params,
    body: AdministratorExtensionToggleValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['EXTENSION_UNAVAILABLE', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. Extensão indisponível: o manifesto não foi encontrado no boot atual.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_TOOLS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_FOUND'], {
        description: 'Recurso não encontrado. Extensão não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['EXTENSION_HAS_TABLE_BINDING'],
        {
          description:
            'Conflito com o estado atual. Extensão vinculada a tabelas: desvincule o escopo antes de desativar.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_EXTENSION_TOGGLE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao alternar status da extensão.',
        },
      ),
    },
  },

  'PATCH /menu/bulk-archive': {
    tags: ['Menu'],
    summary: 'Enviar itens de menu para a lixeira em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorMenuBulkArchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_BULK_ARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /menu/bulk-unarchive': {
    tags: ['Menu'],
    summary: 'Restaurar itens de menu da lixeira em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorMenuBulkUnarchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_BULK_UNARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /menu/reorder': {
    tags: ['Menu'],
    summary: 'Reordenar itens de menu',
    security: [{ cookieAuth: [] }],
    body: AdministratorMenuReorderValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS'],
        { description: 'Requisição inválida. Lista de itens está vazia.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['MENU_NOT_FOUND'], {
        description: 'Recurso não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_REORDER_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /menu/{_id}': {
    tags: ['Menu'],
    summary: 'Atualizar item de menu',
    security: [{ cookieAuth: [] }],
    params: AdministratorMenuUpdateValidator.shape.params,
    body: AdministratorMenuUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'CIRCULAR_REFERENCE',
          'EXTENSION_NOT_ACTIVE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
        ],
        {
          description:
            'Requisição inválida. Use uma imagem enviada para o storage desta instalação · Menu não pode ser pai de si mesmo · Módulo de extensão não está ativo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_FOUND',
          'MENU_NOT_FOUND',
          'PARENT_MENU_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Menu pai não encontrado · Tabela não encontrada · Módulo de extensão não encontrado · Menu não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['MENU_ALREADY_EXISTS', 'SEPARATOR_HAS_CHILDREN'],
        {
          description:
            'Conflito com o estado atual. Separador com submenus ativos não pode mudar de tipo · Menu já existe.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /menu/{_id}/archive': {
    tags: ['Menu'],
    summary: 'Enviar item de menu para a lixeira',
    security: [{ cookieAuth: [] }],
    params: AdministratorMenuArchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['MENU_NOT_FOUND'], {
        description: 'Recurso não encontrado. Menu não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['MENU_ALREADY_ARCHIVED'], {
        description: 'Conflito com o estado atual. Menu já está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_ARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /menu/{_id}/unarchive': {
    tags: ['Menu'],
    summary: 'Restaurar item de menu da lixeira',
    security: [{ cookieAuth: [] }],
    params: AdministratorMenuUnarchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['MENU_NOT_FOUND'], {
        description: 'Recurso não encontrado. Menu não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['MENU_ALREADY_EXISTS', 'MENU_NOT_ARCHIVED', 'PARENT_MENU_TRASHED'],
        {
          description:
            'Conflito com o estado atual. Menu não está na lixeira · Menu já existe · O menu pai está na lixeira. Restaure o pai primeiro.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_UNARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /notifications/read-all': {
    tags: ['Notificações'],
    summary: 'Marcar todas as notificações como lidas',
    description:
      'Marca todas as notificações não lidas do usuário autenticado como lidas. Emite evento via WebSocket para o usuário.',
    security: [{ cookieAuth: [] }],
    response: {
      200: {
        type: 'object',
        properties: { updated: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_NOTIFICATION_MARK_ALL_AS_READ_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /notifications/{_id}/read': {
    tags: ['Notificações'],
    summary: 'Marcar notificação como lida',
    description:
      'Marca uma notificação do usuário autenticado como lida. Emite evento via WebSocket para o usuário.',
    security: [{ cookieAuth: [] }],
    params: AccountNotificationMarkAsReadValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['NOTIFICATION_NOT_FOUND'], {
        description: 'Recurso não encontrado. Notificação não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_NOTIFICATION_MARK_AS_READ_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/bulk-archive': {
    tags: ['Tabelas'],
    summary: 'Enviar tabelas para a lixeira em lote',
    description:
      'Move múltiplas tabelas para a lixeira (trashed=true, trashedAt=timestamp atual). Retorna a quantidade de tabelas afetadas.',
    security: [{ cookieAuth: [] }],
    body: WorkspaceTableBulkArchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_BULK_ARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/bulk-unarchive': {
    tags: ['Tabelas'],
    summary: 'Restaurar tabelas da lixeira em lote',
    description:
      'Restaura múltiplas tabelas da lixeira (trashed=false, trashedAt=null). Tabelas cujo slug já está em uso por uma tabela ativa são puladas e retornadas em "skipped".',
    security: [{ cookieAuth: [] }],
    body: WorkspaceTableBulkUnarchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          modified: { type: 'number' },
          skipped: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_BULK_UNARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/{slug}/archive': {
    tags: ['Tabelas'],
    summary: 'Enviar tabela para a lixeira',
    description:
      'Move uma tabela para a lixeira (soft delete). A tabela pode ser restaurada depois ou excluída permanentemente.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableArchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/tables/archive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `REMOVE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['TABLE_ALREADY_ARCHIVED'], {
        description: 'Conflito com o estado atual. Tabela já está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_ARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/{slug}/fields/{_id}/archive': {
    tags: ['Campos'],
    summary: 'Enviar campo para a lixeira',
    description:
      'Envia um campo para a lixeira definindo trashed=true e desabilitando as propriedades de exibição, formulário, detalhe, filtro e obrigatoriedade. Reconstrói o schema da tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldArchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/fields/archive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NATIVE_FIELD_CANNOT_BE_TRASHED',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campos nativos não podem ser enviados para a lixeira · Campo está bloqueado e não pode ser enviado para a lixeira.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['FIELD_ALREADY_ARCHIVED'], {
        description: 'Conflito com o estado atual. Campo já está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SEND_FIELD_TO_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/{slug}/fields/{_id}/category/{categoryId}': {
    tags: ['Campos'],
    summary: 'Renomear ou mover opção de categoria',
    description:
      'Renomeia e/ou move uma opção de categoria (com os descendentes) para outro pai ou outra posição. Os registros guardam o id da opção e não mudam.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldEditCategoryValidator.shape.params,
    body: WorkspaceFieldEditCategoryValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { field: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'CATEGORY_MOVE_INTO_ITSELF',
          'INVALID_FIELD_TYPE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo não é do tipo CATEGORY · Uma categoria não pode ir para dentro dela mesma · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campo está bloqueado e não aceita mudanças nas categorias.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'CATEGORY_NOT_FOUND',
          'FIELD_NOT_FOUND',
          'PARENT_CATEGORY_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Categoria não encontrada · Categoria pai não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'CATEGORY_ALREADY_EXISTS',
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Categoria já existe neste nível · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_EDIT_CATEGORY_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/fields/{_id}/unarchive': {
    tags: ['Campos'],
    summary: 'Restaurar campo da lixeira',
    description:
      'Restaura um campo da lixeira definindo trashed=false e reabilitando as propriedades de exibição, formulário, detalhe e filtro. Reconstrói o schema da tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldUnarchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/fields/unarchive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['FIELD_NOT_ARCHIVED'], {
        description: 'Conflito com o estado atual. Campo não está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['REMOVE_FIELD_FROM_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/{slug}/groups/{groupSlug}/fields/{fieldId}/unarchive': {
    tags: ['Campos de Grupo'],
    summary: 'Restaurar campo do grupo da lixeira',
    description:
      'Restaura um campo dentro de um FIELD_GROUP da lixeira. Define trashed=false e reabilita as propriedades de exibição.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldGroupUnarchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/field-groups/unarchive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['FIELD_NOT_ARCHIVED'], {
        description: 'Conflito com o estado atual. Campo não está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['REMOVE_GROUP_FIELD_FROM_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tables/{slug}/relationships/{id}/links/reorder': {
    tags: ['Relacionamentos'],
    summary: 'Reordenar vínculos',
    description: 'Atualiza o `order` dos vínculos no lado múltiplo.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRelationshipReorderValidator.shape.params,
    body: WorkspaceRelationshipReorderValidator.shape.body,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['RELATIONSHIP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Relacionamento não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'MODEL_VALIDATION',
          'RELATIONSHIP_ORDER_UNSUPPORTED',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Este relacionamento não tem ordem persistível.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_REORDER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/auto-save': {
    tags: ['Registros'],
    summary: 'Salvar rascunho de registro',
    description:
      'Persiste um registro parcial como rascunho (status="draft") sem disparar validações de obrigatoriedade. Quando "_id" é informado na query, atualiza o rascunho existente (registro já publicado responde 409 ROW_NOT_DRAFT: só muda pelo PUT); caso contrário, cria um novo. Apenas o formato/tipo dos campos preenchidos é validado.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowAutoSaveValidator.shape.params,
    querystring: WorkspaceRowAutoSaveValidator.shape.query,
    body: WorkspaceRowAutoSaveValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/rows/auto-save'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode editar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_NOT_DRAFT',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Registro publicado: salve as alterações pelo formulário · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_AUTO_SAVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/bulk-archive': {
    tags: ['Registros'],
    summary: 'Enviar registros para a lixeira em lote',
    description:
      'Move múltiplos registros para a lixeira, definindo trashed=true e trashedAt. Os registros podem ser restaurados ou excluídos permanentemente depois.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowBulkArchiveValidator.shape.params,
    body: WorkspaceRowBulkArchiveValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_BULK_ARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/bulk-category': {
    tags: ['Registros'],
    summary: 'PATCH /tables/{slug}/rows/bulk-category',
    description:
      'Coloca (`addIds`) e tira (`removeIds`) vários registros de opções de um campo CATEGORY sem mexer nas outras opções de cada um: as pastas do estilo Documentos, onde um item fica em várias pastas. Cada registro passa pela atualização individual; os que falham voltam em `errors` (id -> code) e não abortam o lote.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowBulkCategoryValidator.shape.params,
    body: WorkspaceRowBulkCategoryValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          modified: { type: 'number' },
          errors: { type: 'object', additionalProperties: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode editar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'SERVER_ERROR',
          'UPDATE_ROW_TABLE_ERROR',
          'WORKSPACE_ROW_BULK_CATEGORY_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/bulk-move-list': {
    tags: ['Registros'],
    summary: 'Transferir todos os cards de uma coluna para outra',
    description:
      'Move de uma vez os cards de uma coluna do Kanban para outra, preservando a ordem relativa e colocando-os depois dos que já estavam no destino. `from` e `to` são ids de opção do campo de lista; `null` significa "sem coluna". **As automações do card não rodam** — é uma reorganização do quadro, e o caminho normal dispararia um e-mail por card. Cards que o solicitante não pode escrever voltam em `skipped`, e o que passar do teto de 1000 volta em `remaining`.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowBulkMoveListValidator.shape.params,
    body: WorkspaceRowBulkMoveListValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          moved: { type: 'number' },
          skipped: { type: 'number' },
          remaining: { type: 'number' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Este quadro não tem campo de lista.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_BULK_MOVE_LIST_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/bulk-unarchive': {
    tags: ['Registros'],
    summary: 'Restaurar registros da lixeira em lote',
    description:
      'Restaura múltiplos registros da lixeira, definindo trashed=false e trashedAt=null.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowBulkUnarchiveValidator.shape.params,
    body: WorkspaceRowBulkUnarchiveValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_BULK_UNARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/bulk-update': {
    tags: ['Registros'],
    summary: 'Atualizar registros em lote',
    description:
      'Aplica o mesmo payload parcial `data` a múltiplos registros em uma requisição. Cada registro passa pelo fluxo de atualização individual (validação, hash de senha, script beforeSave e notificação de menções). Best-effort: registros que falham são reportados em `errors` (id -> code) e não abortam o lote.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowBulkUpdateValidator.shape.params,
    body: WorkspaceRowBulkUpdateValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          modified: { type: 'number' },
          errors: { type: 'object', additionalProperties: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode editar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'SERVER_ERROR',
          'UPDATE_ROW_TABLE_ERROR',
          'WORKSPACE_ROW_BULK_UPDATE_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/reorder': {
    tags: ['Registros'],
    summary: 'Reordenar registros',
    description:
      'Grava apenas o campo de ordem de vários registros em uma única operação. Caminho dedicado ao drag-and-drop (kanban): não valida payload de negócio, não roda script beforeSave, não notifica e não popula a resposta. O campo alvo precisa ser `locked` — os campos de ordem são criados e mantidos pela própria visualização.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowReorderValidator.shape.params,
    body: WorkspaceRowReorderValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_NOT_REORDERABLE',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Só campos de ordem gerenciados pela visualização podem ser reordenados.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo de ordem não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_REORDER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/{_id}/archive': {
    tags: ['Registros'],
    summary: 'Enviar registro para a lixeira',
    description:
      'Move um registro para a lixeira definindo o timestamp trashedAt. O registro pode ser restaurado posteriormente ou excluído permanentemente.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowArchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/rows/archive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode remover os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_ALREADY_ARCHIVED',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Registro já está na lixeira · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_ARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/{_id}/unarchive': {
    tags: ['Registros'],
    summary: 'Restaurar registro da lixeira',
    description:
      'Restaura um registro da lixeira limpando o campo trashedAt. Torna o registro ativo novamente.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowUnarchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/rows/unarchive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode restaurar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_NOT_ARCHIVED',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Registro não está na lixeira · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_UNARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/{rowId}/groups/{groupSlug}/auto-save': {
    tags: ['Registros de Grupo'],
    summary: 'Salvar rascunho de item do grupo',
    description:
      'Persiste um item (subdocumento) de um campo FIELD_GROUP como rascunho (status=draft) com dados parciais reais. Sem _id cria um novo item; com _id atualiza o existente. Nunca bloqueia por campo obrigatório ausente. O corpo é dinâmico.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupAutoSaveValidator.shape.params,
    querystring: WorkspaceRowGroupAutoSaveValidator.shape.query,
    body: WorkspaceRowGroupAutoSaveValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/row-groups/auto-save'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode alterar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'GROUP_NOT_FOUND',
          'ITEM_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado · Item não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_AUTO_SAVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/rows/{rowId}/groups/{groupSlug}/{itemId}': {
    tags: ['Registros de Grupo'],
    summary: 'Atualizar item do grupo',
    description:
      'Atualiza um item (subdocumento) existente dentro de um campo FIELD_GROUP de uma row. Semântica PATCH: apenas os campos enviados são atualizados. O corpo é dinâmico.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupUpdateValidator.shape.params,
    body: WorkspaceRowGroupUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/row-groups/update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode alterar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'GROUP_NOT_FOUND',
          'ITEM_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado · Item não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_UPDATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PATCH /tables/{slug}/unarchive': {
    tags: ['Tabelas'],
    summary: 'Restaurar tabela da lixeira',
    description:
      'Restaura uma tabela da lixeira, tornando-a ativa novamente. Bloqueia a restauração quando já existe uma tabela ativa com o mesmo slug.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableUnarchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/tables/unarchive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SLUG_ALREADY_ACTIVE', 'TABLE_NOT_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Tabela não está na lixeira · Já existe uma tabela ativa com este slug. Renomeie ou exclua a tabela ativa antes de restaurar.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_UNARCHIVE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /tools/bpm-modeler/{_id}/restore': {
    tags: ['Tools'],
    summary: 'Restaurar processo da lixeira',
    security: [{ cookieAuth: [] }],
    params: BpmProcessRestoreValidator,
    response: {
      200: OpenApiResponse.detail('core/tools/bpm-modeler/processes/restore'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao mover processo.' },
      ),
    },
  },

  'PATCH /tools/bpm-modeler/{_id}/trash': {
    tags: ['Tools'],
    summary: 'Enviar processo para a lixeira',
    security: [{ cookieAuth: [] }],
    params: BpmProcessTrashValidator,
    response: {
      200: OpenApiResponse.detail('core/tools/bpm-modeler/processes/trash'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao mover processo.' },
      ),
    },
  },

  'PATCH /tools/doc-transcription/config': {
    tags: ['Transcrição de Documentos'],
    summary: 'Atualizar configuração da transcrição de documentos',
    description:
      'Atualiza a configuração singleton via merge parcial (todos os campos opcionais). Restrito a MASTER e ADMINISTRATOR.',
    security: [{ cookieAuth: [] }],
    body: DocTranscriptionUpdateConfigValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          apiUrl: { type: 'string', nullable: true },
          model: { type: 'string', nullable: true },
          documentTypes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                description: { type: 'string', nullable: true },
                responseFields: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      key: { type: 'string' },
                      label: { type: 'string' },
                      type: {
                        type: 'string',
                        enum: ['string', 'date', 'number', 'boolean'],
                      },
                    },
                    additionalProperties: true,
                  },
                },
              },
              additionalProperties: true,
            },
          },
          apiKeyConfigured: { type: 'boolean' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['DUPLICATE_DOCUMENT_TYPE_ID', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. IDs de tipos de documento devem ser únicos.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER, ADMINISTRATOR. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'MODEL_VALIDATION',
          'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Informe a chave da API de novo ao trocar o endereço.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['DOC_TRANSCRIPTION_CONFIG_ERROR', 'SERVER_ERROR'],
        {
          description: 'Erro interno do servidor. Erro ao salvar configuração.',
        },
      ),
    },
  },

  'PATCH /tools/installation-import/plans/{id}': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Salvar o pareamento ajustado na tela de mapeamento',
    description:
      'O plano é um documento, não estado de tela: sem esta rota o ajuste do usuário não sobreviveria a um recarregamento, e o dry-run continuaria olhando para a sugestão automática em vez de para a decisão dele. As sugestões do auto-match são preservadas: elas registram de onde cada linha veio.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportPlanUpdateValidator.shape.params,
    body: InstallationImportPlanUpdateValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          sourceConnectionId: { type: 'string' },
          mode: { type: 'string', enum: ['merge'] },
          errorThreshold: { type: 'number' },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                source: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    slug: { type: 'string' },
                    collection: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                target: {
                  anyOf: [
                    {
                      type: 'object',
                      properties: { id: { type: 'string' } },
                      additionalProperties: true,
                    },
                    {
                      type: 'object',
                      properties: {
                        create: { type: 'boolean' },
                        name: { type: 'string' },
                      },
                      additionalProperties: true,
                    },
                  ],
                },
                scope: {
                  type: 'string',
                  enum: ['table', 'table+fields', 'full'],
                },
                fields: {
                  type: 'array',
                  items: {
                    anyOf: [
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['map'] },
                          target: { type: 'string' },
                          transform: {
                            type: 'object',
                            properties: {
                              dateFormat: {
                                type: 'string',
                                enum: [
                                  'DD/MM/YYYY',
                                  'MM/DD/YYYY',
                                  'YYYY-MM-DD',
                                ],
                              },
                              trim: { type: 'boolean' },
                            },
                            additionalProperties: true,
                          },
                        },
                        additionalProperties: true,
                      },
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['create'] },
                          as: {
                            type: 'object',
                            properties: {
                              name: { type: 'string' },
                              slug: { type: 'string' },
                              type: { type: 'string' },
                              format: {},
                              multiple: { type: 'boolean' },
                              required: { type: 'boolean' },
                              dropdown: {},
                            },
                            additionalProperties: true,
                          },
                        },
                        additionalProperties: true,
                      },
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['ignore'] },
                        },
                        additionalProperties: true,
                      },
                    ],
                  },
                },
                valueMaps: {
                  type: 'object',
                  additionalProperties: {
                    type: 'object',
                    additionalProperties: { type: 'string', nullable: true },
                  },
                },
                filter: { type: 'string', nullable: true },
              },
              additionalProperties: true,
            },
          },
          _id: { type: 'string' },
          targetWorkspace: { type: 'string', nullable: true },
          suggestions: {
            type: 'object',
            additionalProperties: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  source: { type: 'string' },
                  target: { type: 'string', nullable: true },
                  confidence: { type: 'number' },
                  strategy: {
                    type: 'string',
                    enum: [
                      'exact-slug',
                      'normalized-name',
                      'similarity',
                      'unmapped',
                    ],
                  },
                  compat: { type: 'string', enum: ['ok', 'warning', 'error'] },
                  reason: { type: 'string', nullable: true },
                },
                additionalProperties: true,
              },
            },
          },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['IMPORT_PLAN_SOURCE_MISMATCH', 'INVALID_ID', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Tabela é obrigatória para esta ação · A origem desta tabela não pertence ao plano.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_PLAN_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Tabela não encontrada · Plano não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_PLAN_SAVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-group/bulk-archive': {
    tags: ['Grupos de Usuários'],
    summary: 'Enviar grupos para a lixeira em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserGroupBulkArchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_BULK_ARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-group/bulk-unarchive': {
    tags: ['Grupos de Usuários'],
    summary: 'Restaurar grupos da lixeira em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserGroupBulkUnarchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_BULK_UNARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-group/{_id}': {
    tags: ['Grupos de Usuários'],
    summary: 'Atualizar grupo',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserGroupUpdateValidator.shape.params,
    body: AdministratorUserGroupUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'GROUP_CYCLE_DETECTED',
          'GROUP_SELF_REFERENCE',
          'INVALID_ID',
          'USER_GROUP_REFERENCE_NOT_FOUND',
        ],
        {
          description:
            'Requisição inválida. Permissão ou grupo inexistente · Um grupo não pode englobar a si mesmo · Hierarquia de grupos circular detectada.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CANNOT_EDIT_OWN_GROUP',
          'CANNOT_GRANT_UNHELD_PERMISSION',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SYSTEM_GROUP_PROTECTED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Grupos do sistema não podem ser editados · Você não pode editar um grupo do qual faz parte · Você não pode conceder uma permissão que não possui.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_GROUP_NOT_FOUND'], {
        description:
          'Recurso não encontrado. Grupo de usuários não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_PARAMETERS', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Ao menos uma permissão deve ser informada para o grupo de usuários.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-group/{_id}/archive': {
    tags: ['Grupos de Usuários'],
    summary: 'Enviar grupo para a lixeira',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserGroupArchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SYSTEM_GROUP_PROTECTED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Grupos do sistema não podem ser excluídos.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_GROUP_NOT_FOUND'], {
        description: 'Recurso não encontrado. Grupo não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['GROUP_HAS_USERS', 'USER_GROUP_ALREADY_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Grupo possui usuários atribuídos · Grupo já está na lixeira.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SEND_GROUP_TO_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-group/{_id}/unarchive': {
    tags: ['Grupos de Usuários'],
    summary: 'Restaurar grupo da lixeira',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserGroupUnarchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SYSTEM_GROUP_PROTECTED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Grupos do sistema não podem ser editados.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_GROUP_NOT_FOUND'], {
        description: 'Recurso não encontrado. Grupo não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['USER_GROUP_NOT_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Grupo não está na lixeira.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['REMOVE_GROUP_FROM_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-metadata-groups/reorder': {
    tags: ['Metadados do Usuário'],
    summary: 'Reordenar grupos de metadados',
    description: 'Stores the position of each group given. MASTER only.',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserMetadataGroupReorderValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_METADATA_GROUP_REORDER_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-metadata-groups/{_id}': {
    tags: ['Metadados do Usuário'],
    summary: 'Atualizar grupo de metadados',
    description:
      'Changes the name, description and status of the group. The slug does not change. MASTER only.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserMetadataGroupUpdateValidator.shape.params,
    body: AdministratorUserMetadataGroupUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_METADATA_GROUP_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /user-metadata-groups/{_id}/fields/{slug}': {
    tags: ['Metadados do Usuário'],
    summary: 'Update a user metadata group field',
    description:
      'Changes the field configuration and, with position, its place in the group. Slug and type do not change. MASTER only.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserMetadataFieldUpdateValidator.shape.params,
    body: AdministratorUserMetadataFieldUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS'],
        {
          description:
            'Requisição inválida. Informe as opções, sem rótulos repetidos.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_FIELD_NOT_FOUND', 'USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado · Campo de metadados não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_FIELD_VALIDATION', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Regra de validação não se aplica a este tipo de campo.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_UPDATE_ERROR',
          'SERVER_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /users/bulk-archive': {
    tags: ['Usuários'],
    summary: 'Enviar usuários para a lixeira em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserBulkArchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['CANNOT_TRASH_SELF'], {
        description:
          'Conflito com o estado atual. Você não pode enviar a si mesmo para a lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_BULK_ARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /users/bulk-unarchive': {
    tags: ['Usuários'],
    summary: 'Restaurar usuários da lixeira em lote',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserBulkUnarchiveValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_BULK_UNARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /users/bulk-update': {
    tags: ['Usuários'],
    summary: 'Alterar o status de vários usuários',
    description: 'Ativa ou desativa em massa; o próprio autor fica de fora',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserBulkUpdateValidator,
    response: {
      200: {
        type: 'object',
        properties: { modified: { type: 'number' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_BULK_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /users/{_id}': {
    tags: ['Usuários'],
    summary: 'Atualizar usuário',
    description:
      'Atualiza um usuário existente com novos dados, incluindo troca de senha opcional',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserUpdateValidator.shape.params,
    body: AdministratorUserUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'ACCOUNT_CREDENTIALS_INSTALLATION_ONLY',
          'CANNOT_ASSIGN_PRIVILEGED_GROUP',
          'CANNOT_GRANT_UNHELD_PERMISSION',
          'CANNOT_UPDATE_PRIVILEGED_USER',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Você não pode alterar uma conta com autoridade acima da sua · Esta conta também existe fora deste ambiente: senha, e-mail e status só podem ser alterados por quem gerencia usuários na instalação · Apenas MASTER pode atribuir grupos privilegiados · Você não pode conceder uma permissão que não possui.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'USER_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo não encontrado · Usuário não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'CANNOT_DEACTIVATE_SELF',
          'USER_ALREADY_EXISTS',
          'WORKSPACE_MEMBER_GROUPS_READONLY',
        ],
        {
          description:
            'Conflito com o estado atual. Você não pode desativar a si mesmo · Os grupos do ambiente são geridos na tela de membros do ambiente · E-mail já cadastrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /users/{_id}/archive': {
    tags: ['Usuários'],
    summary: 'Enviar usuário para a lixeira',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserArchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'ACCOUNT_REMOVAL_INSTALLATION_ONLY',
          'CANNOT_TRASH_MASTER',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas MASTER pode enviar uma conta privilegiada para a lixeira · Esta conta também existe fora deste ambiente: só quem gerencia usuários na instalação a remove. Para tirá-la deste ambiente, remova o membro.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['CANNOT_TRASH_SELF', 'USER_ALREADY_ARCHIVED'],
        {
          description:
            'Conflito com o estado atual. Você não pode enviar a si mesmo para a lixeira · Usuário já está na lixeira.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_ARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /users/{_id}/unarchive': {
    tags: ['Usuários'],
    summary: 'Restaurar usuário da lixeira',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserUnarchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CANNOT_RESTORE_PRIVILEGED',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas MASTER pode restaurar uma conta privilegiada da lixeira.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['USER_NOT_ARCHIVED'], {
        description:
          'Conflito com o estado atual. Usuário não está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_UNARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PATCH /workspaces/{_id}/archive': {
    tags: ['Workspaces'],
    summary: 'Enviar ambiente para a lixeira',
    description:
      'Envia o workspace para a lixeira. As collections e os arquivos do ambiente são preservados.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceArchiveValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['WORKSPACE_ALREADY_ARCHIVED', 'WORKSPACE_IS_DEFAULT'],
        {
          description:
            'Conflito com o estado atual. Ambiente já está arquivado · O ambiente padrão não pode ser excluído.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_ARCHIVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao excluir workspace.' },
      ),
    },
  },

  'PATCH /workspaces/{_id}/default': {
    tags: ['Workspaces'],
    summary: 'Definir o ambiente padrão',
    description:
      'Promove o ambiente a padrão da instalação: passa a ser o destino do login e deixa de ser arquivável. O padrão anterior perde a marca.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceSetDefaultValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_SET_DEFAULT_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao definir o ambiente padrão.',
        },
      ),
    },
  },

  'PATCH /workspaces/{_id}/unarchive': {
    tags: ['Workspaces'],
    summary: 'Restaurar ambiente da lixeira',
    description:
      'Tira o workspace da lixeira e devolve as memberships arquivadas em cascata.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceUnarchiveValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description:
          'Recurso não encontrado. Ambiente arquivado não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['WORKSPACE_NOT_ARCHIVED'], {
        description:
          'Conflito com o estado atual. Ambiente não está arquivado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_UNARCHIVE_ERROR', 'SERVER_ERROR'],
        {
          description: 'Erro interno do servidor. Erro ao restaurar ambiente.',
        },
      ),
    },
  },

  'POST /authentication/recovery/request-code': {
    tags: ['Autenticação'],
    summary: 'Solicitar código de recuperação de senha',
    description:
      'Gera um código de recuperação de senha e o enfileira para envio por email ao endereço informado (efeito colateral). Retorna 204 sem corpo. Rota pública',
    body: AuthenticationSessionRequestCodeValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_REQUEST_CODE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /authentication/recovery/validate-code': {
    tags: ['Autenticação'],
    summary: 'Validar código de recuperação de senha',
    description:
      'Valida um código de recuperação de senha. Em caso de sucesso, marca o token como utilizado, define os cookies httpOnly accessToken e refreshToken de uma sessão restrita à troca de senha (efeito colateral) e retorna o usuário associado. Rota pública',
    body: AuthenticationSessionValidateCodeValidator,
    response: {
      200: {
        type: 'object',
        properties: { user: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(401, ['USER_INACTIVE'], {
        description:
          'Não autorizado - Autenticação necessária. Usuário inativo.',
      }),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['VALIDATION_TOKEN_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Token de validação não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['VALIDATION_TOKEN_ALREADY_USED'],
        {
          description:
            'Conflito com o estado atual. Token de validação já utilizado.',
        },
      ),
      410: OpenApiResponse.buildErrorResponse(
        410,
        ['VALIDATION_TOKEN_EXPIRED'],
        { description: 'Recurso não está mais disponível. Código expirado.' },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_VALIDATE_CODE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /authentication/refresh-token': {
    tags: ['Autenticação'],
    summary: 'Renovar tokens de autenticação',
    description:
      'Renova os tokens de acesso e refresh a partir do cookie refreshToken. A autenticação se dá pela posse do refresh token (não pelo access token). Em caso de sucesso, define os cookies httpOnly accessToken e refreshToken (efeito colateral) e retorna 204 sem corpo. Rota pública',
    security: [{ cookieAuth: [] }, {}],
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        [
          'INVALID_REFRESH_TOKEN',
          'MISSING_REFRESH_TOKEN',
          'SESSION_REVOKED',
          'USER_INACTIVE',
        ],
        {
          description:
            'Não autorizado - Autenticação necessária. Refresh token ausente · Refresh token inválido ou expirado · Sessão encerrada por reuso de token · Usuário inativo.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_REFRESH_TOKEN_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /authentication/sign-in': {
    tags: ['Autenticação'],
    summary: 'Autenticar usuário (login)',
    description:
      'Autentica um usuário com email e senha. Em caso de sucesso, define os cookies httpOnly accessToken e refreshToken (efeito colateral) e retorna 204 sem corpo. Rota pública',
    body: AuthenticationSessionSignInValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['INVALID_CREDENTIALS', 'USER_INACTIVE'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário inativo · E-mail ou senha inválidos.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['MULTI_ACCOUNT_LIMIT_REACHED'],
        {
          description:
            'Conflito com o estado atual. Limite de contas simultâneas atingido.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_SIGN_IN_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /authentication/sign-out': {
    tags: ['Autenticação'],
    summary: 'Logout do usuário',
    description:
      'Realiza o logout da conta atual ou de todas as contas autenticadas. Requer token de acesso válido',
    security: [{ cookieAuth: [] }],
    body: AuthenticationSessionSignOutValidator,
    response: {
      200: {
        type: 'object',
        properties: { message: {}, activeAccountId: {} },
        additionalProperties: true,
      },
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['VALIDATION_ERROR'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_SIGN_OUT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /authentication/sign-up': {
    tags: ['Autenticação'],
    summary: 'Registrar novo usuário (cadastro)',
    description:
      'Cria uma nova conta de usuário com nome, email e senha (grupo REGISTERED) e enfileira um email de boas-vindas (efeito colateral). Retorna 204 sem corpo. Rota pública',
    body: AuthenticationSessionSignUpValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_SIGN_UP_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /authentication/switch-account': {
    tags: ['Autenticação'],
    summary: 'Trocar conta ativa',
    description:
      'Define qual conta autenticada deve ser usada nas próximas requisições.',
    security: [{ cookieAuth: [] }],
    body: AuthenticationSessionSwitchAccountValidator,
    response: {
      200: {
        type: 'object',
        properties: { activeAccountId: {} },
        additionalProperties: true,
      },
      401: OpenApiResponse.buildErrorResponse(
        401,
        [
          'AUTHENTICATION_REQUIRED',
          'AUTH_ACCOUNT_NOT_FOUND',
          'INVALID_REFRESH_TOKEN',
          'SESSION_REVOKED',
        ],
        {
          description:
            'Não autorizado - Autenticação necessária. Conta autenticada não encontrada · Refresh token inválido ou expirado · Sessão expirada.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['VALIDATION_ERROR'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_SWITCH_ACCOUNT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /chat/upload': {
    tags: ['Chat'],
    summary: 'Upload de arquivo para o chat',
    description:
      'Recebe um único arquivo (imagem PNG/JPG/GIF/WebP ou PDF, máximo 20 MB) e retorna os dados processados para envio via Socket.IO. Imagens são convertidas em data URI base64; PDFs têm o texto extraído.',
    security: [{ cookieAuth: [] }],
    body: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Arquivo a ser enviado (imagem ou PDF, máximo 20 MB)',
        },
      },
    },
    consumes: ['multipart/form-data'],
    response: {
      200: OpenApiResponse.detail('workspace/chat-files/upload'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'CHAT_FILE_MISSING',
          'CHAT_FILE_PDF_ERROR',
          'CHAT_FILE_TOO_LARGE',
          'CHAT_FILE_TYPE_MISMATCH',
          'CHAT_FILE_TYPE_UNSUPPORTED',
          'INVALID_ID',
        ],
        {
          description:
            'Requisição inválida. Nenhum arquivo enviado. · Arquivo muito grande. Tamanho máximo: 20 MB. · O conteúdo do arquivo não corresponde ao tipo declarado. · Não foi possível ler este PDF.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_CHAT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_CHAT_FILE_UPLOAD_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /e/apps/passwords/channels': {
    tags: ['Extensões'],
    summary: 'Cria um canal de senhas (privado por padrão)',
    security: [{ cookieAuth: [] }],
    body: PasswordsChannelCreateValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          private: { type: 'boolean' },
          owner: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  _id: { type: 'string' },
                  name: { type: 'string' },
                  email: { type: 'string' },
                },
                additionalProperties: true,
              },
              { type: 'string' },
            ],
          },
          members: {
            type: 'array',
            items: {
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    _id: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                { type: 'string' },
              ],
            },
          },
          entriesCount: { type: 'number' },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_CHANNEL_CREATE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao criar canal de senhas.',
        },
      ),
    },
  },

  'POST /e/apps/passwords/channels/{channelId}/entries': {
    tags: ['Extensões'],
    summary: 'Cria uma senha no canal (cifrada em repouso)',
    security: [{ cookieAuth: [] }],
    params: PasswordsEntryCreateValidator.shape.params,
    body: PasswordsEntryCreateValidator.shape.body,
    response: {
      201: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          channel: { type: 'string' },
          title: { type: 'string' },
          username: { type: 'string', nullable: true },
          url: { type: 'string', nullable: true },
          secret: { type: 'string' },
          notes: { type: 'string', nullable: true },
          author: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  _id: { type: 'string' },
                  name: { type: 'string' },
                  email: { type: 'string' },
                },
                additionalProperties: true,
              },
              { type: 'string' },
            ],
          },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas membros do canal podem adicionar senhas.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'PASSWORDS_CHANNEL_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_ENTRY_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao criar senha.' },
      ),
    },
  },

  'POST /e/core/repository/install': {
    tags: ['Extensões'],
    summary: 'Instala um app do repositório criando as tabelas do pacote',
    security: [{ cookieAuth: [] }],
    body: RepositoryInstallValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          tableId: { type: 'string' },
          slug: { type: 'string' },
          importedFields: { type: 'number' },
          importedRows: { type: 'number' },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tableId: { type: 'string' },
                slug: { type: 'string' },
                name: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          importedMenus: { type: 'number' },
          renamed: {
            type: 'array',
            items: {
              type: 'object',
              properties: { from: { type: 'string' }, to: { type: 'string' } },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'DATA_TABLE_IDENTITY_MISSING',
          'IMPORT_TABLES_NOT_FOUND',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_PLATFORM',
          'INVALID_TABLE_SLUG',
          'OWNER_ID_REQUIRED',
          'RELATIONSHIP_SELF_LINK',
          'REPOSITORY_INVALID_PACKAGE',
          'REPOSITORY_PACKAGE_CARRIES_CODE',
          'REPOSITORY_PACKAGE_URL_REJECTED',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'STRUCTURE_REQUIRED',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. O pacote deste app não é um arquivo do LowCodeJS. · O pacote deste app contém código de servidor e não pode ser instalado. · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo · O endereço do pacote deste app não é aceito por esta instalação. · Owner ID é obrigatório · Arquivo de importação inválido. Plataforma não reconhecida. · Importação requer ao menos uma tabela com estrutura · Tabela é obrigatória para esta ação · Arquivo de dados sem identificação de tabela. Reexporte na versão atual da plataforma. · Tabela(s) não encontrada(s) no destino. Importe a estrutura primeiro (ou use um arquivo "Completo") antes de carregar os dados.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_TABLE_IMPORT_EXPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'REPOSITORY_APP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Este app não está mais disponível no repositório. · Tabela não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      413: OpenApiResponse.buildErrorResponse(
        413,
        ['REPOSITORY_PACKAGE_TOO_LARGE'],
        {
          description:
            'Payload excede o limite. O pacote deste app é grande demais para ser instalado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_IMPORT_STRUCTURE', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Arquivo de importação com estrutura inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'IMPORT_TABLE_ERROR',
          'REPOSITORY_CATALOG_ERROR',
          'REPOSITORY_INSTALL_ERROR',
          'SERVER_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      502: OpenApiResponse.buildErrorResponse(502, ['REPOSITORY_UNREACHABLE'], {
        description:
          'Falha ao falar com um serviço externo. Não foi possível baixar o pacote do app.',
      }),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['REPOSITORY_DISABLED', 'REPOSITORY_NOT_CONFIGURED'],
        {
          description:
            'Serviço indisponível. O repositório de apps está desativado nesta instalação. · Nenhum endereço de repositório configurado. Defina-o em Configurações.',
        },
      ),
    },
  },

  'POST /files': {
    tags: ['Armazenamento'],
    summary: 'Iniciar upload de arquivo',
    description:
      'Recebe apenas os metadados do arquivo, nunca os bytes. Registra o arquivo como PENDING, abre o upload no destino e devolve as URLs pré-assinadas que o cliente usa para enviar cada parte direto ao armazenamento.',
    security: [{ cookieAuth: [] }],
    body: WorkspaceFileCreateValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          file: {},
          uploadId: { type: 'string', nullable: true },
          partSize: { type: 'number' },
          partCount: { type: 'number' },
          parts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                partNumber: { type: 'number' },
                url: { type: 'string' },
                headers: {},
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'STATIC_NAME_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Sem permissão para trocar os arquivos de marca.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'FILE_EXTENSION_NOT_ALLOWED',
          'FILE_TOO_LARGE',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_CREATE_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível iniciar o upload.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /files/{_id}/complete': {
    tags: ['Armazenamento'],
    summary: 'Concluir upload de arquivo',
    description:
      'Fecha o upload no armazenamento com a lista de partes e seus ETags, promove o registro para UPLOADED e devolve os metadados finais. O tamanho gravado é o que o armazenamento reportou, não o declarado no início.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFileCompleteValidator.shape.params,
    body: WorkspaceFileCompleteValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/files/complete'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['FILE_UPLOAD_COMPLETE_ERROR', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. Não foi possível concluir o upload.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['FILE_UPLOAD_NOT_FOUND'], {
        description: 'Recurso não encontrado. Upload não encontrado.',
      }),
      413: OpenApiResponse.buildErrorResponse(413, ['FILE_TOO_LARGE'], {
        description: 'Payload excede o limite.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['FILE_CONTENT_MISMATCH', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. O conteúdo do arquivo não corresponde à extensão enviada.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_COMPLETE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /mcp': {
    tags: ['Agente de IA'],
    summary: 'POST /mcp',
    response: {
      200: OpenApiResponse.detail('workspace/ai-accesses/mcp'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FILTER_TOO_MANY_VALUES',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Credencial de agente inválida.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CONFIRMATION_REQUIRED',
          'FIELD_NOT_REORDERABLE',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Esta ferramenta grava no quadro e requer confirmação no app (requires confirmation in the app); nada foi aplicado. · Só campos de ordem gerenciados pela visualização podem ser reordenados · Você só pode editar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'FIELD_NOT_FOUND',
          'RESOURCE_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
          'TOOL_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Ferramenta desconhecida · Tabela não encontrada · Registro não encontrado · Campo de ordem não encontrado · Item de checklist inexistente.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['AI_ACCESS_TABLE_NOT_KANBAN', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. O acesso de agente só está disponível em quadros Kanban · Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'SERVER_ERROR',
          'UPDATE_ROW_TABLE_ERROR',
          'WORKSPACE_AI_ACCESS_MCP_ERROR',
        ],
        {
          description:
            'Erro interno do servidor. Falha ao executar a ferramenta.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /menu': {
    tags: ['Menu'],
    summary: 'Criar item de menu',
    security: [{ cookieAuth: [] }],
    body: AdministratorMenuCreateValidator,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['EXTENSION_NOT_ACTIVE', 'INVALID_ID', 'INVALID_PARAMETERS'],
        {
          description:
            'Requisição inválida. Use uma imagem enviada para o storage desta instalação · Módulo de extensão não está ativo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_MENU`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_FOUND', 'PARENT_MENU_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Menu pai não encontrado · Tabela não encontrada · Módulo de extensão não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['MENU_ALREADY_EXISTS'], {
        description: 'Conflito com o estado atual. Menu já existe.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_MENU_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /plugins/register-ip/{slug}/{rowId}': {
    tags: ['Registrar IP'],
    summary: 'Grava o IP do solicitante no registro',
    description:
      'Grava `request.ip` no campo `ip` da row. O IP sai da resolução do Fastify, governada por `TRUSTED_PROXIES`: `X-Forwarded-For` só é lido quando há proxy declarado como confiável.',
    security: [{ cookieAuth: [] }],
    params: RegisterIpRegisterValidator,
    response: {
      200: {
        type: 'object',
        properties: { ip: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'CLIENT_IP_UNRESOLVED',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'IP_FIELD_NOT_FOUND',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Não foi possível determinar o IP de origem. · Esta tabela não possui um campo de texto com slug "ip". · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'EXTENSION_NOT_IN_TABLE_SCOPE',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · O plugin Registrar IP não está habilitado para esta tabela. · Você só pode alterar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['REGISTER_IP_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /profile/confirm-email': {
    tags: ['Perfil'],
    summary: 'Confirmar a troca de email',
    description:
      'Conclui a troca de email com o código do link enviado ao novo endereço: o email pendente vira o de acesso, o link vale uma vez e as sessões abertas caem (é preciso entrar de novo). Retorna 204 sem corpo',
    security: [{ cookieAuth: [] }],
    body: AccountProfileConfirmEmailValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['VALIDATION_TOKEN_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Token de validação não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['USER_ALREADY_EXISTS', 'VALIDATION_TOKEN_ALREADY_USED'],
        {
          description:
            'Conflito com o estado atual. Token de validação já utilizado · E-mail já cadastrado.',
        },
      ),
      410: OpenApiResponse.buildErrorResponse(
        410,
        ['VALIDATION_TOKEN_EXPIRED'],
        { description: 'Recurso não está mais disponível. Código expirado.' },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_PROFILE_CONFIRM_EMAIL_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /setting/test-connection': {
    tags: ['Configurações'],
    summary: 'Testar conexão de armazenamento ou e-mail',
    description:
      'Confere a configuração salva: `storage` prepara o bucket, grava e apaga um arquivo de teste; `email` conecta e autentica no SMTP sem enviar nada. Responde 200 com `success` e a mensagem do resultado.',
    security: [{ cookieAuth: [] }],
    body: AdministratorSettingTestConnectionValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          message: { type: 'string' },
        },
        additionalProperties: true,
      },
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_SETTINGS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['VALIDATION_ERROR'], {
        description: 'Payload recusado pela validação.',
      }),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_SETTING_TEST_CONNECTION_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /setting/test-email': {
    tags: ['Configurações'],
    summary: 'Testar conexão com o servidor SMTP',
    description:
      'Conecta, negocia TLS e autentica no SMTP com os valores do formulário, sem enviar e-mail nem gravar. Senha omitida usa a gravada; trocar o servidor exige informá-la de novo. Só MASTER.',
    security: [{ cookieAuth: [] }],
    body: AdministratorSettingTestEmailValidator,
    response: {
      200: {
        type: 'object',
        properties: { message: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'EMAIL_CONNECTION_FAILED',
          'EMAIL_PASSWORD_REQUIRED',
          'MODEL_VALIDATION',
          'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Informe a senha de novo ao trocar o servidor · Informe a senha do SMTP · Usuário ou senha recusados pelo servidor SMTP.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_SETTING_TEST_EMAIL_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /setting/test-storage': {
    tags: ['Configurações'],
    summary: 'Testar conexão com o armazenamento S3',
    description:
      'Faz um HeadBucket com os valores do formulário, sem gravar. Credencial omitida usa a gravada; trocar o endereço exige informá-la de novo. Só MASTER.',
    security: [{ cookieAuth: [] }],
    body: AdministratorSettingTestStorageValidator,
    response: {
      200: {
        type: 'object',
        properties: { message: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'MODEL_VALIDATION',
          'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
          'STORAGE_CONNECTION_FAILED',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Informe a credencial de novo ao trocar o endereço.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_SETTING_TEST_STORAGE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /setup/step/admin': {
    tags: ['Configuração Inicial'],
    summary: 'Criar administrador MASTER no setup wizard',
    description:
      'Cria o primeiro usuário MASTER e autentica automaticamente. Etapa 1 do setup wizard.',
    body: SetupStepSubmitAdminValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: { type: 'string', nullable: true },
          hasAdmin: { type: 'boolean' },
          steps: {},
          user: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      403: OpenApiResponse.buildErrorResponse(403, ['SETUP_SECRET_REQUIRED'], {
        description:
          'Proibido - Permissão insuficiente. Segredo de bootstrap ausente ou inválido.',
      }),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'MASTER_ALREADY_EXISTS',
          'SETUP_ADMIN_IN_PROGRESS',
          'SETUP_ALREADY_COMPLETED',
          'USER_ALREADY_EXISTS',
        ],
        {
          description:
            'Conflito com o estado atual. O setup já foi concluído · Usuário já existe · O administrador já está sendo criado · Já existe um usuário MASTER.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_ADMIN_ERROR'],
        {
          description: 'Erro interno do servidor. Erro ao criar administrador.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /storage/migration/cleanup': {
    tags: ['Migração de Armazenamento'],
    summary: 'Limpa arquivos do driver antigo após migração',
    description:
      'Apaga fisicamente os arquivos que ficaram no driver antigo após a migração. Restrito ao MASTER.',
    security: [{ cookieAuth: [] }],
    body: AdministratorStorageMigrationCleanupValidator,
    response: {
      202: {
        type: 'object',
        properties: { data: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['CONFIRM_REQUIRED', 'INVALID_ID', 'NO_FILES_TO_CLEANUP'],
        {
          description:
            'Requisição inválida. Confirmação obrigatória para limpeza · Não há arquivos para limpar.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['CLEANUP_NOT_READY', 'MIGRATION_ALREADY_RUNNING'],
        {
          description:
            'Conflito com o estado atual. Já existe uma operação em andamento · Migração não está pronta para limpeza.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_STORAGE_MIGRATION_CLEANUP_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao iniciar limpeza.' },
      ),
    },
  },

  'POST /storage/migration/start': {
    tags: ['Migração de Armazenamento'],
    summary: 'Inicia migração de arquivos entre drivers',
    description:
      'Enfileira um job de background que copia todos os arquivos do driver antigo para o atual. Restrito ao usuário MASTER.',
    security: [{ cookieAuth: [] }],
    body: AdministratorStorageMigrationStartValidator,
    response: {
      202: {
        type: 'object',
        properties: { data: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'NO_FILES_TO_MIGRATE'],
        { description: 'Requisição inválida. Não há arquivos para migrar.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['MIGRATION_ALREADY_RUNNING'],
        {
          description:
            'Conflito com o estado atual. Já existe uma migração em andamento.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_STORAGE_MIGRATION_START_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao iniciar migração.' },
      ),
    },
  },

  'POST /tables': {
    tags: ['Tabelas'],
    summary: 'Criar tabela',
    description:
      'Cria uma nova tabela com campos, configuração e definições de permissões',
    security: [{ cookieAuth: [] }],
    body: WorkspaceTableCreateValidator,
    response: {
      201: OpenApiResponse.detail('workspace/tables/create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'OWNER_REQUIRED',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Proprietário é obrigatório.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['TABLE_ALREADY_EXISTS'], {
        description: 'Conflito com o estado atual. Tabela já existe.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'INVALID_FIELD_SLUG',
          'INVALID_TABLE_SLUG',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Slug de campo inválido.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/imports/file': {
    tags: ['Tabelas'],
    summary: 'Enviar planilha para criar uma tabela',
    description:
      'Recebe um CSV ou XLSX, guarda o arquivo numa sessão de importação e devolve as primeiras linhas cruas, as abas e o separador detectado. Não cria tabela nenhuma: a criação acontece no commit, depois de o usuário revisar o de-para.',
    security: [{ cookieAuth: [] }],
    body: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Planilha a importar (CSV ou XLSX, máximo 25 MB)',
        },
      },
    },
    consumes: ['multipart/form-data'],
    response: {
      201: {
        type: 'object',
        properties: {
          importId: { type: 'string' },
          file: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              size: { type: 'number' },
              extension: {},
            },
            additionalProperties: true,
          },
          sheets: { type: 'array', items: {} },
          delimiter: {},
          encoding: { type: 'string' },
          totalRows: { type: 'number' },
          truncated: { type: 'boolean' },
          rawRows: {
            type: 'array',
            items: { type: 'array', items: { type: 'string' } },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'DELIMITER_NOT_DETECTED',
          'EMPTY_FILE',
          'FILE_IMPORT_FILE_MISSING',
          'FILE_TOO_LARGE',
          'INVALID_FILE_EXTENSION',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'LEGACY_XLS_NOT_SUPPORTED',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Arquivo é obrigatório · Arquivo excede 25MB. · O formato .xls antigo não é suportado. Abra a planilha e salve como .xlsx. · Formato de arquivo inválido. Envie um CSV ou XLSX. · Arquivo vazio. · Não foi possível detectar o separador de colunas do CSV.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_IMPORT_UPLOAD_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/imports/{importId}/analyze': {
    tags: ['Tabelas'],
    summary: 'Analisar a planilha e sugerir o tipo de cada coluna',
    description:
      'Reprocessa o arquivo da sessão com a aba e a linha de cabeçalho escolhidas, e devolve, por coluna, o tipo sugerido, os valores distintos com contagem e uma amostra. A sugestão nunca é imposta: o commit lê a configuração que o usuário deixou.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableImportAnalyzeValidator.shape.params,
    body: WorkspaceTableImportAnalyzeValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          suggestedName: { type: 'string' },
          columnCount: { type: 'number' },
          dataRowCount: { type: 'number' },
          columns: { type: 'array', items: {} },
          previewRows: {
            type: 'array',
            items: { type: 'array', items: { type: 'string' } },
          },
          rawRows: {
            type: 'array',
            items: { type: 'array', items: { type: 'string' } },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FILE_IMPORT_HEADER_OUT_OF_RANGE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · A linha escolhida como cabeçalho não existe no arquivo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FILE_IMPORT_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Importação não encontrada.',
        },
      ),
      410: OpenApiResponse.buildErrorResponse(
        410,
        ['FILE_IMPORT_FILE_EXPIRED'],
        {
          description:
            'Recurso não está mais disponível. O arquivo desta importação já foi descartado. Envie de novo.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_IMPORT_ANALYZE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/imports/{importId}/columns/{columnIndex}/preview': {
    tags: ['Tabelas'],
    summary: 'Recalcular a análise de uma coluna',
    description:
      'Reagrupa os valores de uma única coluna com o tipo e o separador escolhidos. Existe para o wizard não reprocessar o arquivo inteiro a cada troca de dropdown, e porque a análise inicial não sabia se a coluna viraria Tags — sem o separador, o valor distinto é a célula inteira em vez dos tokens.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableImportPreviewColumnValidator.shape.params,
    body: WorkspaceTableImportPreviewColumnValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { column: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FILE_IMPORT_HEADER_OUT_OF_RANGE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · A linha escolhida como cabeçalho não existe no arquivo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'FILE_IMPORT_COLUMN_NOT_FOUND',
          'FILE_IMPORT_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Importação não encontrada · Coluna não encontrada no arquivo.',
        },
      ),
      410: OpenApiResponse.buildErrorResponse(
        410,
        ['FILE_IMPORT_FILE_EXPIRED'],
        {
          description:
            'Recurso não está mais disponível. O arquivo desta importação já foi descartado. Envie de novo.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_IMPORT_PREVIEW_COLUMN_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/imports/{importId}/commit': {
    tags: ['Tabelas'],
    summary: 'Disparar a importação',
    description:
      'Grava o de-para escolhido e enfileira o job que cria a tabela, os campos, as tabelas relacionadas e os registros. Responde 202: o progresso chega pelo Socket.IO no namespace /table-file-import, room job:{plano}:{jobId}, e também por GET /tables/imports/:importId. Idempotente por sessão — um segundo POST devolve o mesmo job.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableImportCommitValidator.shape.params,
    body: WorkspaceTableImportCommitValidator.shape.body,
    response: {
      202: {
        type: 'object',
        properties: { importId: { type: 'string' }, jobId: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FILE_IMPORT_NO_FIELDS',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Selecione ao menos um campo para importar.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FILE_IMPORT_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Importação não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['FILE_IMPORT_DUPLICATED_FIELD'],
        { description: 'Conflito com o estado atual.' },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_IMPORT_COMMIT_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/schema-import': {
    tags: ['Tabelas'],
    summary: 'Importar tabelas em lote a partir de um schema YAML',
    description:
      'Cria múltiplas tabelas em uma única requisição a partir de um YAML declarativo. Cada tabela e seus campos são criados em sequência; erros são reportados individualmente sem abortar as demais. Relacionamentos cross-table dentro do mesmo schema são resolvidos em um segundo passe.',
    security: [{ cookieAuth: [] }],
    body: WorkspaceTableSchemaImportValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          created: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                slug: { type: 'string' },
                fieldCount: { type: 'number' },
              },
              additionalProperties: true,
            },
          },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                message: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_SCHEMA',
          'INVALID_YAML',
          'OWNER_REQUIRED',
          'RELATIONSHIP_CONFIG_MISSING',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Proprietário é obrigatório · Schema inválido · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo · Configuração de relacionamento ausente.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['RELATIONSHIP_TARGET_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Tabela alvo do relacionamento não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'INVALID_FIELD_SLUG',
          'INVALID_TABLE_SLUG',
          'MODEL_VALIDATION',
          'SCHEMA_IMPORT_NOTHING_CREATED',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Slug de campo é obrigatório · Nenhuma tabela do schema foi criada · Slug de tabela inválido.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_SCHEMA_IMPORT_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/{slug}/ai-access': {
    tags: ['Tabelas'],
    summary: 'Gerar credencial de agente para o quadro',
    description:
      'Cria uma credencial que permite a um agente de IA ler e escrever neste quadro **agindo como quem a gerou**. O segredo volta uma unica vez, nesta resposta. A credencial nunca concede remocao. Exige UPDATE_ROW: quem nao pode escrever no quadro pela tela tambem nao pode delegar a escrita.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceAiAccessCreateValidator.shape.params,
    body: WorkspaceAiAccessCreateValidator.shape.body,
    response: {
      201: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          label: { type: 'string' },
          tokenPrefix: { type: 'string' },
          expiresAt: {},
          secret: { type: 'string' },
          mcpUrl: { type: 'string' },
          workspace: { type: 'string', nullable: true },
          name: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['AI_ACCESS_TABLE_NOT_KANBAN', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · O acesso de agente só está disponível em quadros Kanban.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_AI_ACCESS_CREATE_ERROR'],
        {
          description:
            'Erro interno do servidor. Não foi possível gerar a credencial.',
        },
      ),
    },
  },

  'POST /tables/{slug}/fields': {
    tags: ['Campos'],
    summary: 'Criar campo',
    description:
      'Cria um novo campo em uma tabela. O título de exibição é armazenado em name, enquanto slug é a chave técnica segura. Se slug for omitido, a API o gera a partir de name. Para o tipo FIELD_GROUP, cria um novo grupo de campos.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldCreateValidator.shape.params,
    body: WorkspaceFieldCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/fields/create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_SLUG',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_TABLE_SLUG',
          'RELATIONSHIP_CONFIG_MISSING',
          'RELATIONSHIP_NESTED',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela inválida · Relacionamento não pode apontar para uma tabela de grupo · Slug inválido · Configuração de relacionamento ausente · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'RELATIONSHIP_TARGET_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Tabela alvo do relacionamento não encontrada · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'DROPDOWN_OPTION_ALREADY_EXISTS',
          'FIELD_ALREADY_EXIST',
          'FIELD_SLUG_IN_TRASH',
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Campo já existe · Existe um campo com este nome na lixeira. Restaure-o ou exclua-o de vez. · Opções do dropdown não podem ter nomes duplicados · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'INVALID_FIELD_SLUG',
          'INVALID_FIELD_VALIDATION',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Regra de validação não se aplica a este tipo de campo · Slug de campo é obrigatório.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/fields/suggest-slug': {
    tags: ['Campos'],
    summary: 'Sugerir slug do campo',
    description:
      'Sugere um slug de campo seguro, curto e único para uma tabela com base no título de exibição.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldSuggestSlugValidator.shape.params,
    body: WorkspaceFieldSuggestSlugValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { slug: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_SUGGEST_SLUG_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/{slug}/fields/{_id}/category': {
    tags: ['Campos'],
    summary: 'Adicionar opção de categoria',
    description:
      'Adiciona uma nova opção de categoria a um campo do tipo CATEGORY, na raiz ou como filha de uma categoria existente.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldAddCategoryValidator.shape.params,
    body: WorkspaceFieldAddCategoryValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          node: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              parentId: { type: 'string', nullable: true },
            },
            additionalProperties: true,
          },
          field: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_TYPE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo não é do tipo CATEGORY.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campo está bloqueado e não aceita novas categorias.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'PARENT_CATEGORY_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Categoria pai não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['CATEGORY_ALREADY_EXISTS'],
        {
          description:
            'Conflito com o estado atual. Categoria já existe neste nível.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_ADD_CATEGORY_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/{slug}/fields/{_id}/category/{categoryId}/copy': {
    tags: ['Campos'],
    summary: 'Copiar opção de categoria',
    description:
      'Copia uma opção de categoria e os descendentes, com ids novos, para o fim de outro pai (ou da raiz). Os registros ficam só na original.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldCopyCategoryValidator.shape.params,
    body: WorkspaceFieldCopyCategoryValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { node: {}, field: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_TYPE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo não é do tipo CATEGORY · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campo está bloqueado e não aceita novas categorias.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'CATEGORY_NOT_FOUND',
          'FIELD_NOT_FOUND',
          'PARENT_CATEGORY_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Categoria não encontrada · Categoria pai não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_COPY_CATEGORY_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/fields/{_id}/dropdown-option': {
    tags: ['Campos'],
    summary: 'Adicionar opção a um dropdown',
    description:
      'Acrescenta uma opção a um campo DROPDOWN com opções customizadas ligadas. Exige poder criar ou editar registro da tabela, e não UPDATE_FIELD: é o recurso de quem preenche o formulário.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldAddDropdownOptionValidator.shape.params,
    body: WorkspaceFieldAddDropdownOptionValidator.shape.body,
    response: {
      201: {
        type: 'object',
        properties: { option: {}, field: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_TYPE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo não é do tipo DROPDOWN.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CUSTOM_DROPDOWN_OPTIONS_DISABLED',
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campo está bloqueado e não aceita novas opções · Este campo não aceita opções novas.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['DROPDOWN_OPTION_ALREADY_EXISTS'],
        {
          description:
            'Conflito com o estado atual. Opção já existe no dropdown.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_ADD_DROPDOWN_OPTION_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/{slug}/groups/{groupSlug}/fields': {
    tags: ['Campos de Grupo'],
    summary: 'Criar campo do grupo',
    description:
      'Cria um novo campo dentro de um FIELD_GROUP. O título de exibição é armazenado em name, enquanto slug é a chave técnica segura.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldGroupCreateValidator.shape.params,
    body: WorkspaceFieldGroupCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/field-groups/create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
          'INVALID_FIELD_SLUG',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_TABLE_SLUG',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela inválida · Este tipo de campo não é permitido dentro de um grupo · Slug inválido.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'GROUP_IS_TRASHED',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Não é possível criar campos em um grupo na lixeira.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['DROPDOWN_OPTION_ALREADY_EXISTS', 'FIELD_ALREADY_EXIST'],
        {
          description:
            'Conflito com o estado atual. Campo já existe no grupo · Opções do dropdown não podem ter nomes duplicados.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_FIELD_VALIDATION', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Regra de validação não se aplica a este tipo de campo.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_GROUP_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/{slug}/groups/{groupSlug}/fields/{fieldId}/archive': {
    tags: ['Campos de Grupo'],
    summary: 'Enviar campo do grupo para a lixeira',
    description:
      'Move um campo dentro de um FIELD_GROUP para a lixeira. Define trashed=true e desativa as propriedades de exibição.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldGroupArchiveValidator,
    response: {
      200: OpenApiResponse.detail('workspace/field-groups/archive'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS', 'TABLE_REQUIRED'],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NATIVE_FIELD_CANNOT_BE_TRASHED',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campos nativos não podem ser enviados para a lixeira · Campo está bloqueado e não pode ser enviado para a lixeira.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['FIELD_ALREADY_ARCHIVED'], {
        description: 'Conflito com o estado atual. Campo já está na lixeira.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SEND_GROUP_FIELD_TO_TRASH_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tables/{slug}/relationships': {
    tags: ['Relacionamentos'],
    summary: 'Criar relacionamento',
    description:
      'Cria uma RelationshipDefinition (fonte de verdade do vínculo) entre dois lados (source/target). A cardinalidade é derivada do field.multiple de cada lado.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRelationshipCreateValidator.shape.params,
    body: WorkspaceRelationshipCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/relationships/create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_ENDPOINT_MISMATCH',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · O relacionamento precisa ter uma ponta na tabela da rota · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['RELATIONSHIP_ENDPOINT_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Tabela ou campo do relacionamento não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_ALREADY_EXISTS',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado · Já existe um relacionamento para este campo.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/relationships/{id}/links': {
    tags: ['Relacionamentos'],
    summary: 'Vincular registros',
    description:
      'Cria um vínculo (RelationshipLink) entre dois registros, pelos dois lados. `side` indica qual lado é a tabela do `:slug`; `recordId` é o registro deste lado e `otherId` o do outro. Aplica as regras de cardinalidade (canLink).',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRelationshipLinkValidator.shape.params,
    body: WorkspaceRelationshipLinkValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/relationships/link'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'RELATIONSHIP_SIDE_MISMATCH',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Um registro não pode se vincular a si mesmo · O lado informado não corresponde à tabela da rota · Campo obrigatório sem valor · Valor incompatível com o tipo do campo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode alterar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'RELATIONSHIP_FIELD_NOT_FOUND',
          'RELATIONSHIP_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado · Relacionamento não encontrado · Campo do relacionamento não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Já existe um registro com este valor.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_LINK_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/rows': {
    tags: ['Registros'],
    summary: 'Criar registro',
    description:
      'Cria um novo registro em uma tabela com schema dinâmico baseado nos campos da tabela. Autenticação é obrigatória apenas quando a colaboração da tabela é "restrita". Tabelas com colaboração "aberta" ou visibilidade "FORM" permitem acesso público.',
    security: [{ cookieAuth: [] }, {}],
    params: WorkspaceRowCreateValidator.shape.params,
    body: WorkspaceRowCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/rows/create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/{slug}/rows/google-drive': {
    tags: ['Registros'],
    summary: 'POST /tables/{slug}/rows/google-drive',
    description:
      'Cria um registro por arquivo do Google Drive escolhido no Picker, preenchendo os campos pelo mapeamento da tabela (googleDriveFields): título, formato, autor, data de modificação, link e capa. O accessToken é o token de 1 hora que o navegador obteve (escopo drive.file); ele é conferido contra o OAuth client da instância e nunca é guardado. Exige CREATE_ROW. Arquivo que a tabela recusa vai em `failed` e não impede os outros.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGoogleDriveInsertValidator.shape.params,
    body: WorkspaceRowGoogleDriveInsertValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/rows/google-drive-insert'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'GOOGLE_DRIVE_TOKEN_INVALID',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · O acesso ao Google Drive expirou ou não pertence a este sistema. Autorize novamente.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'GOOGLE_DRIVE_NOT_CONFIGURED',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. A integração com o Google Drive não está configurada nesta instalação · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'GOOGLE_DRIVE_MAPPING_REQUIRED',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Mapeie o campo do título antes de inserir arquivos do Google Drive.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GOOGLE_DRIVE_INSERT_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      502: OpenApiResponse.buildErrorResponse(
        502,
        ['GOOGLE_DRIVE_UNAVAILABLE'],
        {
          description:
            'Falha ao falar com um serviço externo. Não foi possível falar com o Google Drive. Tente novamente.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/{slug}/rows/google-drive/documents': {
    tags: ['Registros'],
    summary: 'POST /tables/{slug}/rows/google-drive/documents',
    description:
      'Cria um Google Docs, Sheets ou Slides no Drive do usuário e um registro que o vincula, preenchido pelo mapeamento da tabela (googleDriveFields). O accessToken é o token de 1 hora que o navegador obteve (escopo drive.file) e nunca é guardado. Exige CREATE_ROW.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGoogleDriveDocumentCreateValidator.shape.params,
    body: WorkspaceRowGoogleDriveDocumentCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.detail(
        'workspace/rows/google-drive-document-create',
      ),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'GOOGLE_DRIVE_TOKEN_INVALID',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · O acesso ao Google Drive expirou ou não pertence a este sistema. Autorize novamente.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'GOOGLE_DRIVE_NOT_CONFIGURED',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. A integração com o Google Drive não está configurada nesta instalação · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'GOOGLE_DRIVE_MAPPING_REQUIRED',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Mapeie o campo do título antes de inserir arquivos do Google Drive.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GOOGLE_DRIVE_DOCUMENT_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      502: OpenApiResponse.buildErrorResponse(
        502,
        ['GOOGLE_DRIVE_UNAVAILABLE'],
        {
          description:
            'Falha ao falar com um serviço externo. Não foi possível falar com o Google Drive. Tente novamente.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/{slug}/rows/imports/csv': {
    tags: ['Registros'],
    summary: 'Importar registros de CSV',
    description:
      'Enfileira um job de importação CSV em background. Progresso via Socket.IO namespace /csv-import, room job:{jobId}, ou por polling em GET /tables/{slug}/rows/imports/csv/{jobId}. O header X-Timezone (IANA) define o fuso das datas sem hora. Exige IMPORT_ROW_CSV e CREATE_ROW na tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowImportCsvValidator.shape.params,
    querystring: WorkspaceRowImportCsvValidator.shape.query,
    response: {
      202: {
        type: 'object',
        properties: { jobId: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_CSV_FILE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Arquivo CSV é obrigatório · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `IMPORT_ROW_CSV` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      413: OpenApiResponse.buildErrorResponse(413, ['CSV_FILE_TOO_LARGE'], {
        description:
          'Payload excede o limite. Arquivo CSV muito grande. Tamanho máximo: 20 MB.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_IMPORT_CSV_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/{slug}/rows/imports/files/archive': {
    tags: ['Registros'],
    summary: 'Enviar um .zip para criar um registro por arquivo',
    description:
      'Guarda o .zip numa sessão de lote e devolve a lista de arquivos que ele contém, já sem diretórios, __MACOSX e dotfiles. Não descompacta e não cria registro nenhum: isso é do commit, depois de o usuário revisar os títulos.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFileBatchUploadValidator,
    body: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Arquivo .zip com os anexos (máximo 100 MB)',
        },
      },
    },
    consumes: ['multipart/form-data'],
    response: {
      201: OpenApiResponse.detail('workspace/file-batches/upload'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'ARCHIVE_EMPTY',
          'ARCHIVE_EMPTY_FILE',
          'ARCHIVE_EXTENSION_INVALID',
          'ARCHIVE_FILE_REQUIRED',
          'ARCHIVE_INVALID',
          'ARCHIVE_TOO_MANY_FILES',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Arquivo compactado é obrigatório · Só arquivos .zip são aceitos. Descompacte um .rar ou .7z e envie os arquivos soltos. · O arquivo enviado está vazio · O arquivo compactado não tem nenhum arquivo aproveitável · Não foi possível ler o arquivo compactado. Envie um .zip válido. · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      413: OpenApiResponse.buildErrorResponse(413, ['ARCHIVE_TOO_LARGE'], {
        description:
          'Payload excede o limite. O arquivo compactado passa do limite de 100 MB.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_BATCH_UPLOAD_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tables/{slug}/rows/imports/files/commit': {
    tags: ['Registros'],
    summary: 'Criar um registro por arquivo do lote',
    description:
      'Enfileira o job que grava os anexos e cria os registros. Progresso em tempo real pelo namespace Socket.IO /row-file-batch. Com `batchId`, o lote veio do envio de um .zip; sem ele, o lote nasce aqui a partir de arquivos que o navegador já enviou pelo upload em partes. Com `batchId`, e idempotente: um segundo POST devolve o mesmo job. Sem ele, o cabecalho opcional `Idempotency-Key` (8 a 128 letras, digitos, hifens ou sublinhados, gerado pelo cliente uma vez por intencao e reaproveitado no retry) faz o mesmo: o mesmo dono com a mesma chave recebe o mesmo lote e o mesmo job; a chave em andamento responde 409 IDEMPOTENCY_KEY_IN_PROGRESS.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFileBatchCommitValidator.shape.params,
    body: WorkspaceFileBatchCommitValidator.shape.body,
    response: {
      202: {
        type: 'object',
        properties: { batchId: { type: 'string' }, jobId: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_FILE_BATCH_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Lote não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'IDEMPOTENCY_KEY_IN_PROGRESS',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Uma requisição com este Idempotency-Key ainda está em processamento · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'IDEMPOTENCY_KEY_INVALID',
          'MODEL_VALIDATION',
          'ROW_FILE_BATCH_ENTRY_DUPLICATED',
          'ROW_FILE_BATCH_ENTRY_EMPTY',
          'ROW_FILE_BATCH_ENTRY_UNKNOWN',
          'ROW_FILE_BATCH_FILE_FIELD_INVALID',
          'ROW_FILE_BATCH_REQUIRED_FIELDS',
          'ROW_FILE_BATCH_TITLE_FIELD_INVALID',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · O Idempotency-Key precisa ter de 8 a 128 letras, dígitos, hífens ou sublinhados · O campo de título precisa ser um campo de texto desta tabela · O campo de anexo precisa ser um campo de arquivo desta tabela.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_BATCH_COMMIT_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/rows/{_id}/evaluation': {
    tags: ['Registros'],
    summary: 'Adiciona avaliação a um registro',
    description:
      'Adiciona ou atualiza uma avaliação numérica do usuário em um campo de avaliação de um registro. Cada usuário tem uma única avaliação por campo (upsert). Retorna o registro atualizado.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowEvaluationValidator.shape.params,
    body: WorkspaceRowEvaluationValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/rows/evaluation'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'EVALUATION_FIELD_NOT_FOUND',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo de avaliação não encontrado nesta tabela · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_EVALUATION_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/rows/{_id}/files/{fieldId}/versions': {
    tags: ['Registros'],
    summary: 'Enviar nova versão do arquivo',
    description:
      'O arquivo enviado (o id de um upload da própria conta, pelo multipart de `/files`) passa a ser o do campo FILE, e os que ele substitui entram nas versões. Passa pela edição comum do registro.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowFileVersionCreateValidator.shape.params,
    body: WorkspaceRowFileVersionCreateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/rows/file-version-create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode editar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado · Campo de arquivo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'FILE_VERSION_STORAGE_UNKNOWN',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Arquivo não encontrado entre os seus envios.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'SERVER_ERROR',
          'UPDATE_ROW_TABLE_ERROR',
          'WORKSPACE_ROW_FILE_VERSION_CREATE_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/rows/{_id}/files/{fieldId}/versions/{versionId}/restore':
    {
      tags: ['Registros'],
      summary: 'Restaurar versão do arquivo',
      description:
        'A versão volta a ser o arquivo do campo FILE e o arquivo atual entra nas versões no lugar dela. Nada é apagado do armazenamento.',
      security: [{ cookieAuth: [] }],
      params: WorkspaceRowFileVersionRestoreValidator,
      response: {
        200: OpenApiResponse.detail('workspace/rows/file-version-restore'),
        400: OpenApiResponse.buildErrorResponse(
          400,
          [
            'INVALID_ID',
            'INVALID_PARAMETERS',
            'RELATIONSHIP_SELF_LINK',
            'ROW_VALUE_REQUIRED',
            'ROW_VALUE_TYPE_MISMATCH',
            'TABLE_REQUIRED',
          ],
          {
            description:
              'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
          },
        ),
        401: OpenApiResponse.buildErrorResponse(
          401,
          ['AUTHENTICATION_REQUIRED'],
          { description: 'Não autorizado - Autenticação necessária.' },
        ),
        403: OpenApiResponse.buildErrorResponse(
          403,
          [
            'FORBIDDEN',
            'INSUFFICIENT_PERMISSIONS',
            'NOT_A_WORKSPACE_MEMBER',
            'OWN_ROW_ONLY',
            'ROW_WRITE_RESTRICTED',
            'SESSION_SCOPE_FORBIDDEN',
            'USER_NOT_ACTIVE',
          ],
          {
            description:
              'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode editar os seus próprios registros.',
          },
        ),
        404: OpenApiResponse.buildErrorResponse(
          404,
          [
            'FIELD_NOT_FOUND',
            'FILE_VERSION_NOT_FOUND',
            'ROW_NOT_FOUND',
            'TABLE_NOT_FOUND',
          ],
          {
            description:
              'Recurso não encontrado. Tabela não encontrada · Registro não encontrado · Campo de arquivo não encontrado · Versão não encontrada.',
          },
        ),
        409: OpenApiResponse.buildErrorResponse(
          409,
          [
            'FIELD_TYPE_CHANGE_INCOMPATIBLE',
            'RELATIONSHIP_LINK_DUPLICATE',
            'RELATIONSHIP_RESTRICT',
            'RELATIONSHIP_SOURCE_LIMIT',
            'RELATIONSHIP_SOURCE_MAX',
            'RELATIONSHIP_TARGET_LIMIT',
            'RELATIONSHIP_TARGET_MAX',
            'ROW_UNIQUE_VIOLATION',
          ],
          {
            description:
              'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
          },
        ),
        422: OpenApiResponse.buildErrorResponse(
          422,
          ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
          {
            description:
              'Payload recusado pela validação. Requisição inválida.',
          },
        ),
        500: OpenApiResponse.buildErrorResponse(
          500,
          [
            'SERVER_ERROR',
            'UPDATE_ROW_TABLE_ERROR',
            'WORKSPACE_ROW_FILE_VERSION_RESTORE_ERROR',
          ],
          { description: 'Erro interno do servidor.' },
        ),
        501: OpenApiResponse.buildErrorResponse(
          501,
          ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
          { description: 'Falha.' },
        ),
      },
    },

  'POST /tables/{slug}/rows/{_id}/forum/messages': {
    tags: ['Registros'],
    summary: 'Cria uma mensagem de fórum no canal (registro)',
    description:
      'Adiciona uma mensagem ao registro de uma tabela com estilo FORUM. Apenas o criador ou membros podem postar em canais privados. A mensagem deve ter texto ou pelo menos um anexo. Menções geram notificação por email.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowForumMessageCreateValidator.shape.params,
    body: WorkspaceRowForumMessageCreateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/rows/forum-message-create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FORUM_ATTACHMENT_INVALID',
          'FORUM_MESSAGES_FIELD_NOT_FOUND',
          'FORUM_MESSAGE_EMPTY',
          'FORUM_TABLE_REQUIRED',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · A mensagem precisa ter texto ou anexo · Anexo inválido: envie apenas arquivos deste ambiente · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo · Este recurso existe apenas em tabelas de fórum · Campo de mensagens do fórum não encontrado.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'FORUM_CHANNEL_ACCESS_DENIED',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Sem permissão para postar neste canal.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FORUM_MESSAGE_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/rows/{_id}/reaction': {
    tags: ['Registros'],
    summary: 'Adiciona reação a um registro',
    description:
      'Adiciona ou atualiza uma reação (like/unlike) do usuário em um campo de reação de um registro. Cada usuário tem uma única reação por campo (upsert). Retorna o registro atualizado.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowReactionValidator.shape.params,
    body: WorkspaceRowReactionValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/rows/reaction'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'REACTION_FIELD_NOT_FOUND',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo de reação não encontrado nesta tabela · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_REACTION_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tables/{slug}/rows/{rowId}/groups/{groupSlug}': {
    tags: ['Registros de Grupo'],
    summary: 'Criar item do grupo',
    description:
      'Adiciona um novo item (subdocumento) ao array de um campo FIELD_GROUP dentro de uma row. O corpo é dinâmico e validado contra os campos do grupo.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowGroupCreateValidator.shape.params,
    body: WorkspaceRowGroupCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.detail('workspace/row-groups/create'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `CREATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode alterar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['GROUP_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_GROUP_CREATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tools/bpm-modeler': {
    tags: ['Tools'],
    summary: 'Criar processo BPM',
    description: 'Grava o título e o XML BPMN 2.0 desenhado no editor.',
    security: [{ cookieAuth: [] }],
    body: BpmProcessCreateValidator,
    response: {
      201: OpenApiResponse.detail('core/tools/bpm-modeler/processes/create'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['BPM_XML_INVALID', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao criar processo.' },
      ),
    },
  },

  'POST /tools/bpm-modeler/{_id}/analyze': {
    tags: ['Tools'],
    summary: 'Analisar o diagrama',
    description:
      'Lê o XML salvo, cruza com os elementos já mapeados e devolve uma linha por elemento com o estado (new, mapped, changed, missing) e a tarefa de usuário a montante.',
    security: [{ cookieAuth: [] }],
    params: BpmProcessAnalyzeValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          rows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                bpmnId: { type: 'string' },
                type: { type: 'string' },
                name: { type: 'string' },
                state: {
                  type: 'string',
                  enum: ['new', 'mapped', 'changed', 'missing'],
                },
                sourceBpmnId: { type: 'string', nullable: true },
                element: {
                  type: 'object',
                  properties: {
                    bpmnId: { type: 'string' },
                    type: { type: 'string' },
                    name: { type: 'string' },
                    config: {
                      type: 'object',
                      properties: {
                        sourceBpmnId: { type: 'string', nullable: true },
                      },
                      additionalProperties: true,
                      nullable: true,
                    },
                  },
                  additionalProperties: true,
                  nullable: true,
                },
              },
              additionalProperties: true,
            },
          },
          unmapped: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                bpmnId: { type: 'string' },
                name: { type: 'string' },
                type: {},
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
        ],
        {
          description:
            'Requisição inválida. Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['BPM_XML_INVALID', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_ANALYZE_ERROR', 'SERVER_ERROR'],
        {
          description: 'Erro interno do servidor. Erro ao analisar o diagrama.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tools/bpm-modeler/{_id}/apply': {
    tags: ['Tools'],
    summary: 'Aplicar o mapeamento',
    description:
      'Cria as tabelas das tarefas de usuário, grava os blocos de código nos métodos das tabelas de origem e persiste os elementos. Linhas com remove apagam o registro e o bloco; remapTo troca o id do elemento.',
    security: [{ cookieAuth: [] }],
    params: BpmProcessApplyValidator.shape.params,
    body: BpmProcessApplyValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          elements: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                bpmnId: { type: 'string' },
                type: {},
                name: { type: 'string' },
                enabled: { type: 'boolean' },
                config: {
                  type: 'object',
                  properties: {
                    tableId: { type: 'string', nullable: true },
                    tableSlug: { type: 'string', nullable: true },
                    action: {},
                    formSchema: {},
                    kind: {},
                    sourceBpmnId: { type: 'string', nullable: true },
                    dmnXml: { type: 'string', nullable: true },
                  },
                  additionalProperties: true,
                },
                methodKey: {},
                mappedAt: {},
              },
              additionalProperties: true,
            },
          },
          createdTables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _id: { type: 'string' },
                name: { type: 'string' },
                slug: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          touchedMethods: {
            type: 'array',
            items: {
              type: 'object',
              properties: { tableSlug: { type: 'string' }, methodKey: {} },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo · Tabela é obrigatória para esta ação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'BPM_TABLE_METHODS_FORBIDDEN',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'BPM_PROCESS_NOT_FOUND',
          'BPM_TABLE_NOT_FOUND',
          'EXTENSION_NOT_ACTIVE',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Tabela não encontrada · Processo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'BPM_SOURCE_TABLE_MISSING',
          'BPM_XML_INVALID',
          'INVALID_FIELD_SLUG',
          'INVALID_TABLE_SLUG',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Slug de campo inválido.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_APPLY_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao aplicar o mapeamento.',
        },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tools/bpm-modeler/{_id}/suggest': {
    tags: ['Tools'],
    summary: 'Sugerir o mapeamento por IA',
    description:
      'Manda os elementos do diagrama e a lista de tabelas ao provedor de IA configurado em Configurações e devolve uma sugestão por elemento, no mesmo formato do apply. 422 AI_NOT_CONFIGURED quando o assistente está desligado.',
    security: [{ cookieAuth: [] }],
    params: BpmProcessSuggestValidator,
    response: {
      200: OpenApiResponse.detail('core/tools/bpm-modeler/processes/suggest'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'AI_NOT_CONFIGURED',
          'BPM_XML_INVALID',
          'LLM_INVALID_RESPONSE',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. O XML do diagrama não é BPMN 2.0 válido · Assistente IA desligado ou sem chave configurada · A IA não devolveu um mapeamento válido; tente de novo.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_SUGGEST_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao pedir a sugestão.' },
      ),
      502: OpenApiResponse.buildErrorResponse(502, ['LLM_REQUEST_FAILED'], {
        description:
          'Falha ao falar com um serviço externo. Falha ao consultar o provedor de IA.',
      }),
    },
  },

  'POST /tools/clone-table': {
    tags: ['Tools'],
    summary: 'Clone table',
    description:
      'Clones one or more tables using table IDs and an optional name/prefix',
    security: [{ cookieAuth: [] }],
    body: CloneTableCreateValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          tableId: {},
          slug: {},
          tables: {},
          fieldIdMap: {},
          fieldIdMaps: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'OWNER_ID_REQUIRED',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Owner ID é obrigatório · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_CLONE_TABLE`. Exige a permissão `CREATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
          'TABLE_ALREADY_EXISTS',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado · Já existe uma tabela com este nome.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_RAW_DOCUMENT_KEY', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Documento com chave inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['CLONE_TABLE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao clonar tabela.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tools/doc-transcription/transcribe': {
    tags: ['Transcrição de Documentos'],
    summary: 'Transcrever documento',
    description:
      'Recebe um arquivo via multipart/form-data junto do campo documentTypeId e devolve os campos transcritos pela API externa. Restrito a MASTER e ADMINISTRATOR.',
    body: {
      type: 'object',
      required: ['file', 'documentTypeId'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Arquivo do documento a transcrever',
        },
        documentTypeId: {
          maxLength: 255,
          type: 'string',
          description: 'ID do tipo de documento cadastrado na config',
        },
      },
    },
    consumes: ['multipart/form-data'],
    response: {
      200: {
        type: 'object',
        properties: {
          documentTypeId: { type: 'string' },
          documentTypeName: { type: 'string' },
          fields: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                label: { type: 'string' },
                type: {},
                value: {
                  anyOf: [
                    { type: 'string' },
                    { type: 'number' },
                    { type: 'boolean' },
                    { type: 'null' },
                  ],
                },
              },
              additionalProperties: true,
            },
          },
          raw: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'API_KEY_NOT_CONFIGURED',
          'API_NOT_CONFIGURED',
          'API_URL_REJECTED',
          'DOCUMENT_TYPE_ID_REQUIRED',
          'DOCUMENT_TYPE_NOT_FOUND',
          'DOC_FILE_EMPTY',
          'DOC_FILE_TOO_LARGE',
          'DOC_FILE_TYPE_UNSUPPORTED',
          'FILE_REQUIRED',
          'INVALID_ID',
        ],
        {
          description:
            'Requisição inválida. Arquivo não enviado · Campo documentTypeId é obrigatório · Arquivo muito grande. Tamanho máximo: 20 MB. · Arquivo vazio. · URL da API de transcrição não configurada. Acesse Ferramentas > Transcrição de Documentos para configurar. · API Key não configurada. Acesse Ferramentas > Transcrição de Documentos para configurar. · Tipo de documento não encontrado na configuração · A URL da API de transcrição não é um destino permitido. Corrija-a em Ferramentas > Transcrição de Documentos.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['MODEL_VALIDATION'], {
        description: 'Payload recusado pela validação.',
      }),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'TRANSCRIPTION_INTERNAL_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro interno ao processar transcrição.',
        },
      ),
      502: OpenApiResponse.buildErrorResponse(
        502,
        [
          'TRANSCRIPTION_API_ERROR',
          'TRANSCRIPTION_API_INVALID_RESPONSE',
          'TRANSCRIPTION_API_UNREACHABLE',
          'TRANSCRIPTION_RESPONSE_TOO_LARGE',
        ],
        {
          description:
            'Falha ao falar com um serviço externo. A API de transcrição recusou o documento. · A API de transcrição respondeu num formato inesperado. Confira a URL configurada. · A API de transcrição devolveu uma resposta grande demais. · Não foi possível conectar à API de transcrição.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tools/export-table': {
    tags: ['Tools'],
    summary: 'Export table',
    description:
      'Exports one or more table structures and/or data as JSON (multi-table format v2)',
    body: TablesImportExportTableExportValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          header: {
            type: 'object',
            properties: {
              version: { type: 'string' },
              platform: { type: 'string' },
              tableName: { type: 'string' },
              tableSlug: { type: 'string' },
              exportedBy: { type: 'string' },
              exportedAt: { type: 'string' },
              exportType: {
                type: 'string',
                enum: ['structure', 'data', 'full'],
              },
              tablesCount: { type: 'number' },
              menusCount: { type: 'number' },
            },
            additionalProperties: true,
          },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tableSlug: { type: 'string' },
                tableName: { type: 'string' },
                structure: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    slug: { type: 'string' },
                    description: { type: 'string', nullable: true },
                    style: { type: 'string' },
                    fields: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string' },
                          slug: { type: 'string' },
                          type: {},
                          required: { type: 'boolean' },
                          multiple: { type: 'boolean' },
                          format: {},
                          validations: { type: 'array', items: {} },
                          showInFilter: { type: 'boolean' },
                          showInParentList: { type: 'boolean' },
                          visibleInParentList: { type: 'boolean' },
                          permissions: {},
                          widthInForm: { type: 'number', nullable: true },
                          widthInList: { type: 'number', nullable: true },
                          widthInDetail: { type: 'number', nullable: true },
                          defaultValue: {
                            anyOf: [
                              { type: 'string' },
                              { type: 'array', items: { type: 'string' } },
                              { type: 'null' },
                            ],
                          },
                          locked: { type: 'boolean' },
                          relationship: {
                            type: 'object',
                            properties: {
                              tableSlug: { type: 'string' },
                              fieldSlug: { type: 'string' },
                              order: { type: 'string', enum: ['asc', 'desc'] },
                              relationshipId: {
                                type: 'string',
                                nullable: true,
                              },
                              side: {},
                              onDelete: {},
                              visible: { type: 'boolean' },
                            },
                            additionalProperties: true,
                            nullable: true,
                          },
                          dropdown: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                id: { type: 'string' },
                                label: { type: 'string' },
                                color: { type: 'string', nullable: true },
                              },
                              additionalProperties: true,
                            },
                          },
                          category: {},
                          group: {
                            type: 'object',
                            properties: { slug: { type: 'string' } },
                            additionalProperties: true,
                            nullable: true,
                          },
                        },
                        additionalProperties: true,
                      },
                    },
                    groups: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          slug: { type: 'string' },
                          name: { type: 'string' },
                          fields: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                name: { type: 'string' },
                                slug: { type: 'string' },
                                type: {},
                                required: { type: 'boolean' },
                                multiple: { type: 'boolean' },
                                format: {},
                                validations: { type: 'array', items: {} },
                                showInFilter: { type: 'boolean' },
                                showInParentList: { type: 'boolean' },
                                visibleInParentList: { type: 'boolean' },
                                permissions: {},
                                widthInForm: {},
                                widthInList: {},
                                widthInDetail: {},
                                defaultValue: {
                                  anyOf: [{}, {}, { type: 'null' }],
                                },
                                locked: { type: 'boolean' },
                                relationship: {},
                                dropdown: { type: 'array', items: {} },
                                category: {},
                                group: {},
                              },
                              additionalProperties: true,
                            },
                          },
                        },
                        additionalProperties: true,
                      },
                    },
                    fieldOrderList: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    fieldOrderForm: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    fieldOrderFilter: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    fieldOrderDetail: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    layoutFields: {
                      type: 'object',
                      additionalProperties: { type: 'string', nullable: true },
                    },
                    rowSlugFieldSlug: { type: 'string', nullable: true },
                    methods: {
                      type: 'object',
                      properties: {
                        onLoad: {
                          type: 'object',
                          properties: {
                            code: { type: 'string', nullable: true },
                          },
                          additionalProperties: true,
                        },
                        beforeSave: {
                          type: 'object',
                          properties: {
                            code: { type: 'string', nullable: true },
                          },
                          additionalProperties: true,
                        },
                        afterSave: {
                          type: 'object',
                          properties: {
                            code: { type: 'string', nullable: true },
                          },
                          additionalProperties: true,
                        },
                      },
                      additionalProperties: true,
                    },
                  },
                  additionalProperties: true,
                },
                data: {
                  type: 'object',
                  properties: {
                    totalRows: { type: 'number' },
                    rows: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          _originalId: { type: 'string' },
                          _originalCreator: { type: 'string' },
                        },
                        additionalProperties: true,
                      },
                    },
                  },
                  additionalProperties: true,
                },
              },
              additionalProperties: true,
            },
          },
          menus: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                _originalId: { type: 'string' },
                name: { type: 'string' },
                slug: { type: 'string' },
                type: { type: 'string' },
                parent: { type: 'string', nullable: true },
                url: { type: 'string', nullable: true },
                html: { type: 'string', nullable: true },
                order: { type: 'number' },
                isInitial: { type: 'boolean' },
                tableSlug: { type: 'string', nullable: true },
                extension: {
                  type: 'object',
                  properties: {
                    pkg: { type: 'string' },
                    extensionId: { type: 'string' },
                  },
                  additionalProperties: true,
                  nullable: true,
                },
              },
              additionalProperties: true,
            },
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'MISSING_RELATED_TABLES',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
          'TABLE_SLUG_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Informe ao menos uma tabela para exportar · Tabela é obrigatória para esta ação · Existem tabelas relacionadas fora da seleção. Inclua-as ou confirme exportar mesmo assim. · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'INSUFFICIENT_PERMISSIONS', 'USER_NOT_ACTIVE'],
        {
          description:
            'Proibido - Permissão insuficiente. Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela(s) não encontrada(s).',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['EXPORT_TABLE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao exportar tabela.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tools/export-table/archive': {
    tags: ['Tools'],
    summary: 'Export table with attached files',
    description:
      'Exports one or more tables with their data and the files attached to the rows as a ZIP: the same JSON package as `export-table` (`pacote.json`), a `arquivos.json` that links each file to its row and field, and the files under `arquivos/`. Capped at 2000 files and 512 MB. The headers `X-Export-Files-Included` and `X-Export-Files-Skipped` count what went in and what had no binary.',
    body: TablesImportExportTableExportArchiveValidator,
    response: {
      200: OpenApiResponse.file('Arquivo para download'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'MISSING_RELATED_TABLES',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
          'TABLE_SLUG_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo · Informe ao menos uma tabela para exportar · Tabela é obrigatória para esta ação · Existem tabelas relacionadas fora da seleção. Inclua-as ou confirme exportar mesmo assim.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'INSUFFICIENT_PERMISSIONS', 'USER_NOT_ACTIVE'],
        {
          description:
            'Proibido - Permissão insuficiente. Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela(s) não encontrada(s).',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['EXPORT_FILES_LIMIT_EXCEEDED', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['EXPORT_TABLE_ARCHIVE_ERROR', 'EXPORT_TABLE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao exportar tabela.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tools/generate-test-data': {
    tags: ['Tools'],
    summary: 'Gerar dados de teste',
    description:
      'Inicia um job assíncrono para gerar registros de teste em massa para uma tabela selecionada.',
    security: [{ cookieAuth: [] }],
    body: GenerateTestDataGenerateValidator,
    response: {
      202: {
        type: 'object',
        properties: { jobId: { type: 'string' }, message: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_TEST_DATA_GENERATOR`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Tabela não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['GENERATE_TEST_DATA_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tools/generate-test-data/estimate': {
    tags: ['Tools'],
    summary: 'Estimar geração de dados de teste',
    description:
      'Calcula, sem gerar nada, o tamanho médio por linha, quantos registros serão inseridos de verdade (teto por orçamento de bytes) x simulados, o espaço estimado e avisos de impacto.',
    security: [{ cookieAuth: [] }],
    body: GenerateTestDataEstimateValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          requested: { type: 'number' },
          rowBytes: { type: 'number' },
          realTargetQuantity: { type: 'number' },
          simulatedQuantity: { type: 'number' },
          estimatedRealBytes: { type: 'number' },
          estimatedRealBytesHuman: { type: 'string' },
          cappedBy: {
            type: 'string',
            enum: ['requested', 'hard_cap', 'budget'],
          },
          willSimulate: { type: 'boolean' },
          warnings: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_TEST_DATA_GENERATOR`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Tabela não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['GENERATE_TEST_DATA_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'POST /tools/import-table': {
    tags: ['Tools'],
    summary: 'Import table',
    description: 'Imports a table from a previously exported JSON',
    body: TablesImportExportTableImportValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          tableId: { type: 'string' },
          slug: { type: 'string' },
          importedFields: { type: 'number' },
          importedRows: { type: 'number' },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tableId: { type: 'string' },
                slug: { type: 'string' },
                name: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          importedMenus: { type: 'number' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'DATA_TABLE_IDENTITY_MISSING',
          'DUPLICATE_FIELD_SLUGS',
          'DUPLICATE_MENU_SLUGS',
          'DUPLICATE_TABLE_SLUGS',
          'IMPORT_CONFLICTS',
          'IMPORT_TABLES_NOT_FOUND',
          'INVALID_FIELD_NAME',
          'INVALID_FIELD_SLUG',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_PLATFORM',
          'INVALID_TABLE_SLUG',
          'OWNER_ID_REQUIRED',
          'PACKAGE_TOO_LARGE',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'STRUCTURE_REQUIRED',
          'TABLE_REQUIRED',
          'TABLE_SLUG_ALREADY_EXISTS',
        ],
        {
          description:
            'Requisição inválida. Owner ID é obrigatório · Arquivo de importação inválido. Plataforma não reconhecida. · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo · Importação requer ao menos uma tabela com estrutura · Tabela é obrigatória para esta ação · Arquivo de dados sem identificação de tabela. Reexporte na versão atual da plataforma. · Tabela(s) não encontrada(s) no destino. Importe a estrutura primeiro (ou use um arquivo "Completo") antes de carregar os dados. · Arquivo de importação possui campo sem título · Arquivo de importação possui slugs de campo duplicados · Há tabelas com nomes que geram o mesmo slug. Use nomes distintos. · Há itens de menu com nomes que geram o mesmo slug. Use nomes distintos. · Já existe(m) tabela(s) com este(s) slug(s), inclusive na lixeira. Renomeie a(s) tabela(s) ou esvazie a lixeira e tente novamente. · Conflitos de slug impedem a importação.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'INSUFFICIENT_PERMISSIONS', 'USER_NOT_ACTIVE'],
        {
          description:
            'Proibido - Permissão insuficiente. Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_IMPORT_STRUCTURE', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Arquivo de importação com estrutura inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_TABLE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tools/import-table/archive': {
    tags: ['Tools'],
    summary: 'Import table with attached files',
    description:
      'Imports the ZIP produced by `POST /tools/export-table/archive`: the package comes from `pacote.json`, and each file listed in `arquivos.json` becomes a new storage attached back to its row (or group item). Same guards and result as `POST /tools/import-table`, plus `restoredFiles` and `skippedFiles`.',
    body: {
      type: 'object',
      properties: {
        options: {
          type: 'string',
          description:
            'JSON with the same options of the JSON route, without `fileContent`: `name`, `tables`, `menus` and `jobId`. It comes before the file.',
        },
        file: {
          type: 'string',
          format: 'binary',
          description:
            'The .zip generated by "Export with files" (200 MB at most)',
        },
      },
    },
    consumes: ['multipart/form-data'],
    response: {
      201: {
        type: 'object',
        properties: {
          tableId: { type: 'string' },
          slug: { type: 'string' },
          importedFields: { type: 'number' },
          importedRows: { type: 'number' },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tableId: { type: 'string' },
                slug: { type: 'string' },
                name: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          importedMenus: { type: 'number' },
          restoredFiles: { type: 'number' },
          skippedFiles: { type: 'number' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'ARCHIVE_EMPTY',
          'ARCHIVE_INVALID',
          'ARCHIVE_TOO_MANY_FILES',
          'DATA_TABLE_IDENTITY_MISSING',
          'IMPORT_ARCHIVE_FILE_MISSING',
          'IMPORT_ARCHIVE_PACKAGE_INVALID',
          'IMPORT_TABLES_NOT_FOUND',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_PLATFORM',
          'INVALID_TABLE_SLUG',
          'OWNER_ID_REQUIRED',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'STRUCTURE_REQUIRED',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Envie o .zip do export · O arquivo compactado não tem nenhum arquivo aproveitável · Não foi possível ler o arquivo compactado. Envie um .zip válido. · Owner ID é obrigatório · Arquivo de importação inválido. Plataforma não reconhecida. · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Limite de página inválido · Um registro não pode se vincular a si mesmo · Importação requer ao menos uma tabela com estrutura · Tabela é obrigatória para esta ação · Arquivo de dados sem identificação de tabela. Reexporte na versão atual da plataforma. · Tabela(s) não encontrada(s) no destino. Importe a estrutura primeiro (ou use um arquivo "Completo") antes de carregar os dados.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        {
          description:
            'Não autorizado - Autenticação necessária. Usuário não autenticado.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'INSUFFICIENT_PERMISSIONS', 'USER_NOT_ACTIVE'],
        {
          description:
            'Proibido - Permissão insuficiente. Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      413: OpenApiResponse.buildErrorResponse(
        413,
        ['IMPORT_ARCHIVE_TOO_LARGE'],
        { description: 'Payload excede o limite.' },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'IMPORT_FILES_LIMIT_EXCEEDED',
          'INVALID_IMPORT_STRUCTURE',
          'MODEL_VALIDATION',
        ],
        {
          description:
            'Payload recusado pela validação. Arquivo de importação com estrutura inválida.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_TABLE_ARCHIVE_ERROR', 'IMPORT_TABLE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /tools/installation-import/connections': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Testar e salvar uma conexão de origem',
    description:
      'Conecta na instalação de origem em modo somente leitura, detecta o vetor de capacidades dela (workspaces, banco de dados separado, modelo de permissões, relacionamentos, markers de migração) e salva a conexão. Reconectar a mesma origem atualiza o registro existente em vez de duplicá-lo.',
    security: [{ cookieAuth: [] }],
    body: InstallationImportConnectionCreateValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string' },
          systemDatabase: { type: 'string' },
          dataDatabase: { type: 'string', nullable: true },
          capabilities: {
            type: 'object',
            properties: {
              hasWorkspaces: { type: 'boolean' },
              hasSeparateDataDatabase: { type: 'boolean' },
              hasNewPermissions: { type: 'boolean' },
              hasRelationshipDefinitions: { type: 'boolean' },
              migrationMarkers: { type: 'array', items: { type: 'string' } },
              hasPostgresData: { type: 'boolean' },
            },
            additionalProperties: true,
            nullable: true,
          },
          lastTestedAt: { type: 'string', nullable: true },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'IMPORT_CONNECTION_FAILED',
          'IMPORT_DATA_DATABASE_REQUIRED',
          'INVALID_ID',
        ],
        {
          description:
            'Requisição inválida. Não foi possível conectar na instalação de origem. Verifique a URL, as credenciais e o nome do banco. · Esta origem guarda as coleções dinâmicas em um banco separado. Informe o nome desse banco em "dataDatabase".',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['EXTENSION_NOT_ACTIVE'], {
        description:
          'Recurso não encontrado. Extensão não encontrada ou inativa.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'MODEL_VALIDATION',
          'SOURCE_DATA_DRIVER_UNSUPPORTED',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. A instalação de origem guarda as tabelas de dados no Postgres, e a importação ainda só lê origens no MongoDB.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_CONNECTION_SAVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tools/installation-import/plans': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Criar um plano de migração com o pareamento já sugerido',
    description:
      'Lê a metadata da origem, compara com as tabelas do ambiente atual e devolve o plano com o auto-match em cascata (slug idêntico, nome normalizado, similaridade) e a confiança de cada sugestão. Par de tipos incompatível nunca vira sugestão de mapeamento: o campo cai para criação ou fica de fora, sempre com o motivo visível. O plano é persistido; a tela pode fechar no meio.',
    security: [{ cookieAuth: [] }],
    body: InstallationImportPlanCreateValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          sourceConnectionId: { type: 'string' },
          mode: { type: 'string', enum: ['merge'] },
          errorThreshold: { type: 'number' },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                source: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    slug: { type: 'string' },
                    collection: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                target: {
                  anyOf: [
                    {
                      type: 'object',
                      properties: { id: { type: 'string' } },
                      additionalProperties: true,
                    },
                    {
                      type: 'object',
                      properties: {
                        create: { type: 'boolean' },
                        name: { type: 'string' },
                      },
                      additionalProperties: true,
                    },
                  ],
                },
                scope: {
                  type: 'string',
                  enum: ['table', 'table+fields', 'full'],
                },
                fields: {
                  type: 'array',
                  items: {
                    anyOf: [
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['map'] },
                          target: { type: 'string' },
                          transform: {
                            type: 'object',
                            properties: {
                              dateFormat: {
                                type: 'string',
                                enum: [
                                  'DD/MM/YYYY',
                                  'MM/DD/YYYY',
                                  'YYYY-MM-DD',
                                ],
                              },
                              trim: { type: 'boolean' },
                            },
                            additionalProperties: true,
                          },
                        },
                        additionalProperties: true,
                      },
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['create'] },
                          as: {
                            type: 'object',
                            properties: {
                              name: { type: 'string' },
                              slug: { type: 'string' },
                              type: { type: 'string' },
                              format: {},
                              multiple: { type: 'boolean' },
                              required: { type: 'boolean' },
                              dropdown: {},
                            },
                            additionalProperties: true,
                          },
                        },
                        additionalProperties: true,
                      },
                      {
                        type: 'object',
                        properties: {
                          source: { type: 'string' },
                          action: { type: 'string', enum: ['ignore'] },
                        },
                        additionalProperties: true,
                      },
                    ],
                  },
                },
                valueMaps: {
                  type: 'object',
                  additionalProperties: {
                    type: 'object',
                    additionalProperties: { type: 'string', nullable: true },
                  },
                },
                filter: { type: 'string', nullable: true },
              },
              additionalProperties: true,
            },
          },
          _id: { type: 'string' },
          targetWorkspace: { type: 'string', nullable: true },
          suggestions: {
            type: 'object',
            additionalProperties: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  source: { type: 'string' },
                  target: { type: 'string', nullable: true },
                  confidence: { type: 'number' },
                  strategy: {
                    type: 'string',
                    enum: [
                      'exact-slug',
                      'normalized-name',
                      'similarity',
                      'unmapped',
                    ],
                  },
                  compat: { type: 'string', enum: ['ok', 'warning', 'error'] },
                  reason: { type: 'string', nullable: true },
                },
                additionalProperties: true,
              },
            },
          },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['IMPORT_INTROSPECTION_FAILED', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. Não foi possível ler a tabela da instalação de origem.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'IMPORT_CONNECTION_NOT_FOUND',
          'IMPORT_SOURCE_TABLE_NOT_FOUND',
          'IMPORT_TARGET_TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Conexão de origem não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_PLAN_SAVE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tools/installation-import/plans/{id}/apply': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Disparar a importação',
    description:
      'Cria o job e o enfileira. Responde 202 imediatamente: a importação corre em segundo plano e o progresso é consultado em `/jobs/:id`. Plano com pendências é recusado aqui, antes de o job existir. Modo `merge`: nada é apagado no destino, e reexecutar o mesmo plano faz upsert pela chave `_source`.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportJobStartValidator,
    response: {
      202: {
        type: 'object',
        properties: { jobId: { type: 'string' }, status: { type: 'string' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['IMPORT_PLAN_INVALID', 'INVALID_ID'],
        {
          description:
            'Requisição inválida. O plano tem pendências e não pode ser aplicado. Corrija o mapeamento e tente de novo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_PLAN_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Plano não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['IMPORT_APPLY_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /tools/installation-import/plans/{id}/dry-run': {
    tags: ['Importar de Outra Instalação'],
    summary: 'Simular a importação sem gravar nada',
    description:
      'Roda o plano contra os primeiros registros da origem e devolve, por campo, o valor original, o valor transformado e o status. Nenhuma escrita acontece, nem no destino, e muito menos na origem. Usa o mesmo resolvedor e o mesmo conversor do apply, para que preview e execução não possam divergir. Plano com problema estrutural volta 200 com `issues` preenchido: é o apply que recusa.',
    security: [{ cookieAuth: [] }],
    params: InstallationImportPlanPreviewValidator.shape.params,
    body: InstallationImportPlanPreviewValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          planId: { type: 'string' },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                table: { type: 'string' },
                field: { type: 'string', nullable: true },
                message: { type: 'string' },
              },
              additionalProperties: true,
            },
          },
          tables: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                source: { type: 'string' },
                target: { type: 'string' },
                willCreateTable: { type: 'boolean' },
                willCreateFields: { type: 'array', items: { type: 'string' } },
                totalRows: { type: 'number' },
                sampled: { type: 'number' },
                rows: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      sourceId: { type: 'string' },
                      status: {
                        type: 'string',
                        enum: ['ok', 'warning', 'error'],
                      },
                      fields: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            source: { type: 'string' },
                            target: { type: 'string' },
                            original: {},
                            transformed: {},
                            status: {
                              type: 'string',
                              enum: ['ok', 'warning', 'error'],
                            },
                            reason: { type: 'string', nullable: true },
                          },
                          additionalProperties: true,
                        },
                      },
                    },
                    additionalProperties: true,
                  },
                },
                summary: {
                  type: 'object',
                  properties: {
                    ok: { type: 'number' },
                    warning: { type: 'number' },
                    error: { type: 'number' },
                  },
                  additionalProperties: true,
                },
              },
              additionalProperties: true,
            },
          },
          summary: {
            type: 'object',
            properties: {
              ok: { type: 'number' },
              warning: { type: 'number' },
              error: { type: 'number' },
            },
            additionalProperties: true,
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['IMPORT_DRY_RUN_FAILED'], {
        description:
          'Requisição inválida. Não foi possível simular a importação. Verifique se a instalação de origem continua acessível.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_INSTALLATION_IMPORT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'IMPORT_PLAN_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Plano não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(422, ['VALIDATION_ERROR'], {
        description: 'Payload recusado pela validação.',
      }),
      500: OpenApiResponse.buildErrorResponse(500, ['SERVER_ERROR'], {
        description: 'Erro interno do servidor.',
      }),
    },
  },

  'POST /user-group': {
    tags: ['Grupos de Usuários'],
    summary: 'Criar grupo',
    description: 'Cria um grupo com nome, descrição e permissões atribuídas',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserGroupCreateValidator,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'USER_GROUP_REFERENCE_NOT_FOUND'],
        { description: 'Requisição inválida. Permissão ou grupo inexistente.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CANNOT_GRANT_UNHELD_PERMISSION',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SYSTEM_GROUP_PROTECTED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USER_GROUPS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Nome reservado para um grupo de sistema · Você não pode conceder uma permissão que não possui.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['GROUP_EXISTS'], {
        description: 'Conflito com o estado atual. Grupo já existe.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_PARAMETERS', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Ao menos uma permissão deve ser informada para o grupo de usuários.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_GROUP_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /user-metadata-groups': {
    tags: ['Metadados do Usuário'],
    summary: 'Criar grupo de metadados',
    description:
      'Creates an empty group at the end of the list. The slug is born from the name and never changes: it is the key of the values stored in the user. MASTER only.',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserMetadataGroupCreateValidator,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS'],
        { description: 'Requisição inválida.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['USER_METADATA_GROUP_ALREADY_EXISTS'],
        {
          description:
            'Conflito com o estado atual. Já existe um grupo com esse nome.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_METADATA_GROUP_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /user-metadata-groups/{_id}/fields': {
    tags: ['Metadados do Usuário'],
    summary: 'Create a user metadata group field',
    description:
      'Adds a field at the end of the group. It takes only the types that fit the user (text, date, list and category). MASTER only.',
    security: [{ cookieAuth: [] }],
    params: AdministratorUserMetadataFieldCreateValidator.shape.params,
    body: AdministratorUserMetadataFieldCreateValidator.shape.body,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'INVALID_PARAMETERS'],
        { description: 'Requisição inválida.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_METADATA_GROUP_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Grupo de metadados não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['USER_METADATA_FIELD_ALREADY_EXISTS'],
        {
          description:
            'Conflito com o estado atual. Já existe um campo com esse nome no grupo.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_FIELD_VALIDATION', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Regra de validação não se aplica a este tipo de campo.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        [
          'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_CREATE_ERROR',
          'SERVER_ERROR',
        ],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /users': {
    tags: ['Usuários'],
    summary: 'Criar usuário',
    description:
      'Cria uma nova conta de usuário com nome, email, senha e atribui a um grupo',
    security: [{ cookieAuth: [] }],
    body: AdministratorUserCreateValidator,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['GROUP_NOT_INFORMED', 'INVALID_ID'],
        { description: 'Requisição inválida. Grupo não informado.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CANNOT_ASSIGN_PRIVILEGED_GROUP',
          'CANNOT_GRANT_UNHELD_PERMISSION',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_USERS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas MASTER pode atribuir grupos privilegiados · Você não pode conceder uma permissão que não possui.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['GROUP_NOT_FOUND'], {
        description: 'Recurso não encontrado. Grupo não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['USER_ALREADY_EXISTS'], {
        description: 'Conflito com o estado atual.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_USER_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'POST /workspaces': {
    tags: ['Workspaces'],
    summary: 'Criar ambiente',
    description:
      'Cria um ambiente isolado com database, grupos de sistema e prefixo de storage próprios. O criador entra como administrador.',
    security: [{ cookieAuth: [] }],
    body: AdministratorWorkspaceCreateValidator,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['WORKSPACE_CLONE_SOURCE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Ambiente de origem não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['WORKSPACE_ALREADY_EXISTS', 'WORKSPACE_SLUG_TRASHED'],
        {
          description:
            'Conflito com o estado atual. Este identificador pertence a um ambiente excluído. Os dados dele ainda existem, então o identificador não pode ser reaproveitado. Escolha outro. · Já existe um workspace com este identificador.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_CREATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao criar workspace.' },
      ),
    },
  },

  'POST /workspaces/import': {
    tags: ['Workspaces'],
    summary: 'Importar ambiente',
    description:
      'Cria um ambiente novo a partir de um pacote exportado. É cópia, nunca movimentação: o ambiente de origem continua onde estava.',
    security: [{ cookieAuth: [] }],
    body: AdministratorWorkspaceImportValidator,
    response: {
      201: {
        type: 'object',
        properties: {
          imported: {
            type: 'object',
            properties: {
              tables: { type: 'number' },
              fields: { type: 'number' },
              menus: { type: 'number' },
            },
            additionalProperties: true,
          },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['WORKSPACE_ALREADY_EXISTS', 'WORKSPACE_SLUG_TRASHED'],
        {
          description:
            'Conflito com o estado atual. Este identificador pertence a um ambiente arquivado. Os dados dele ainda existem, então o identificador não pode ser reaproveitado. Escolha outro. · Já existe um workspace com este identificador.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_IMPORT_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao importar ambiente.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'POST /workspaces/{_id}/members': {
    tags: ['Workspaces'],
    summary: 'Convidar membro',
    description:
      'Vincula uma conta existente ao workspace com um ou mais grupos deste ambiente.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceMemberInviteValidator.shape.params,
    body: AdministratorWorkspaceMemberInviteValidator.shape.body,
    response: {
      201: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_GROUP_MISMATCH', 'WORKSPACE_TARGET_MISSING'],
        {
          description:
            'Requisição inválida. Ambiente não informado · Um ou mais grupos não pertencem a este workspace.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CANNOT_GRANT_UNHELD_PERMISSION',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo · Você não pode conceder uma permissão que não possui.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['USER_NOT_FOUND', 'WORKSPACE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Workspace não encontrado · Usuário não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['WORKSPACE_MEMBER_EXISTS'],
        {
          description:
            'Conflito com o estado atual. Este usuário já é membro do workspace.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_MEMBER_INVITE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao convidar membro.' },
      ),
    },
  },

  'PUT /authentication/recovery/update-password': {
    tags: ['Autenticação'],
    summary: 'Atualizar senha após recuperação',
    description:
      'Atualiza a senha do usuário identificado pela sessão de recuperação (definida após a validação do código; uma sessão de uso normal recebe 403) e enfileira um email de confirmação (efeito colateral). Retorna 204 sem corpo',
    security: [{ cookieAuth: [] }],
    body: AuthenticationSessionResetPasswordValidator,
    response: {
      204: OpenApiResponse.nothing('Sucesso, sem corpo'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'NOT_A_WORKSPACE_MEMBER',
          'RECOVERY_CODE_NOT_VALIDATED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Valide um código de recuperação antes de trocar a senha.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['AUTHENTICATION_SESSION_RESET_PASSWORD_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /e/apps/passwords/channels/{channelId}': {
    tags: ['Extensões'],
    summary: 'Atualiza um canal de senhas (apenas o dono)',
    security: [{ cookieAuth: [] }],
    params: PasswordsChannelUpdateValidator.shape.params,
    body: PasswordsChannelUpdateValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          private: { type: 'boolean' },
          owner: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  _id: { type: 'string' },
                  name: { type: 'string' },
                  email: { type: 'string' },
                },
                additionalProperties: true,
              },
              { type: 'string' },
            ],
          },
          members: {
            type: 'array',
            items: {
              anyOf: [
                {
                  type: 'object',
                  properties: {
                    _id: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string' },
                  },
                  additionalProperties: true,
                },
                { type: 'string' },
              ],
            },
          },
          entriesCount: { type: 'number' },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_OWNER_REQUIRED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas o dono do canal pode editá-lo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'PASSWORDS_CHANNEL_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_CHANNEL_UPDATE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao atualizar canal de senhas.',
        },
      ),
    },
  },

  'PUT /e/apps/passwords/channels/{channelId}/entries/{entryId}': {
    tags: ['Extensões'],
    summary: 'Atualiza uma senha do canal',
    security: [{ cookieAuth: [] }],
    params: PasswordsEntryUpdateValidator.shape.params,
    body: PasswordsEntryUpdateValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          channel: { type: 'string' },
          title: { type: 'string' },
          username: { type: 'string', nullable: true },
          url: { type: 'string', nullable: true },
          secret: { type: 'string' },
          notes: { type: 'string', nullable: true },
          author: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  _id: { type: 'string' },
                  name: { type: 'string' },
                  email: { type: 'string' },
                },
                additionalProperties: true,
              },
              { type: 'string' },
            ],
          },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
          'SESSION_SCOPE_FORBIDDEN',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_PASSWORD_VAULT`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas membros do canal podem editar senhas.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'PASSWORDS_CHANNEL_NOT_FOUND',
          'PASSWORDS_ENTRY_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Canal não encontrado · Senha não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['PASSWORDS_ENTRY_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor. Erro ao atualizar senha.' },
      ),
    },
  },

  'PUT /plugins/cascade-dropdown/tables/{slug}/fields/{fieldId}/config': {
    tags: ['Dropdown em Cascata'],
    summary: 'Salvar configuração do dropdown em cascata',
    description:
      'Salva a configuração do dropdown em cascata de um campo de relacionamento.',
    security: [{ cookieAuth: [] }],
    params: CascadeDropdownSaveConfigValidator.shape.params,
    body: CascadeDropdownSaveConfigValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          targetTableSlug: { type: 'string' },
          targetFieldId: { type: 'string' },
          targetFieldSlug: { type: 'string' },
          sourceTableId: { type: 'string' },
          sourceTableSlug: { type: 'string' },
          parentFieldId: { type: 'string' },
          parentFieldSlug: { type: 'string' },
          childFieldId: { type: 'string' },
          childFieldSlug: { type: 'string' },
          enabled: { type: 'boolean' },
          parentWidth: { type: 'number' },
          childWidth: { type: 'number' },
          filters: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                fieldId: { type: 'string' },
                fieldSlug: { type: 'string' },
                fieldType: { type: 'string' },
                operator: {
                  type: 'string',
                  enum: [
                    'equals',
                    'not_equals',
                    'contains',
                    'is_empty',
                    'is_not_empty',
                    'date_between',
                  ],
                },
                value: { type: 'string', nullable: true },
                values: { type: 'array', items: { type: 'string' } },
                dateStart: { type: 'string', nullable: true },
                dateEnd: { type: 'string', nullable: true },
              },
              additionalProperties: true,
            },
          },
          createdAt: {},
          updatedAt: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'CASCADE_RELATIONSHIP_MISMATCH',
          'FIELD_MUST_BE_RELATIONSHIP',
          'INVALID_CHILD_FIELD',
          'INVALID_FILTER_FIELD',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_PARENT_FIELD',
          'RELATIONSHIP_NOT_CONFIGURED',
          'SOURCE_TABLE_MISMATCH',
          'TABLE_REQUIRED',
          'UNSUPPORTED_CHILD_FIELD_TYPE',
          'UNSUPPORTED_FILTER_FIELD_TYPE',
          'UNSUPPORTED_PARENT_FIELD_TYPE',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · O campo precisa ser do tipo relacionamento · Relacionamento não configurado · A tabela fonte deve ser a tabela relacionada ao campo · Campo pai inválido · Campo pai deve ser um relacionamento · Campo de filtro inválido · Campo de filtro deve ser um relacionamento · O campo pai e o campo de filtro precisam apontar para a mesma tabela · Filtro aponta para um campo inválido · Tipo de campo não suportado para filtro.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FILTER_FIELD_HIDDEN',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Filtro aponta para um campo que você não pode ver.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'EXTENSION_NOT_ACTIVE',
          'FIELD_NOT_FOUND',
          'SOURCE_TABLE_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa · Campo não encontrado · Tabela fonte não encontrada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['CASCADE_DROPDOWN_SAVE_CONFIG_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PUT /plugins/conditional-fields/tables/{slug}/config': {
    tags: ['Plugins'],
    summary: 'Atualiza a configuração de campos condicionais da tabela.',
    security: [{ cookieAuth: [] }],
    body: ConditionalFieldsUpdateConfigValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          tableId: { type: 'string' },
          tableSlug: { type: 'string' },
          rules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                sourceFieldId: { type: 'string' },
                sourceFieldSlug: { type: 'string' },
                sourceValue: { type: 'string' },
                showFieldIds: { type: 'array', items: { type: 'string' } },
                hideFieldIds: { type: 'array', items: { type: 'string' } },
              },
              additionalProperties: true,
            },
          },
          createdAt: {},
          updatedAt: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'CONDITIONAL_FIELD_RULE_CONFLICT',
          'CONDITIONAL_FIELD_SOURCE_AS_TARGET',
          'CONDITIONAL_FIELD_SOURCE_MISMATCH',
          'CONDITIONAL_FIELD_SOURCE_NOT_FOUND',
          'CONDITIONAL_FIELD_SOURCE_VALUE_NOT_FOUND',
          'CONDITIONAL_FIELD_TARGET_NOT_FOUND',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo controlador não encontrado · Campo controlador inválido · Valor da condição não encontrado no campo controlador · O campo controlador não pode ser afetado pela própria regra · Campo alvo não encontrado · Uma regra não pode mostrar e ocultar o mesmo campo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Extensão não encontrada ou inativa.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['CONDITIONAL_FIELDS_UPDATE_CONFIG_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
    },
  },

  'PUT /profile': {
    tags: ['Perfil'],
    summary: 'Atualizar perfil',
    description:
      'Atualiza nome, email e preferências; a troca de senha exige a senha atual',
    security: [{ cookieAuth: [] }],
    body: AccountProfileUpdateValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED', 'INVALID_CREDENTIALS'],
        {
          description:
            'Não autorizado - Autenticação necessária. Senha atual incorreta.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Esta sessão não autoriza esta operação · Você não é membro deste workspace.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['USER_NOT_FOUND'], {
        description: 'Recurso não encontrado. Usuário não encontrado.',
      }),
      409: OpenApiResponse.buildErrorResponse(409, ['USER_ALREADY_EXISTS'], {
        description: 'Conflito com o estado atual. E-mail já cadastrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ACCOUNT_PROFILE_UPDATE_ERROR', 'SERVER_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /setting': {
    tags: ['Configurações'],
    summary: 'Atualizar configuração',
    description:
      'Atualiza as configurações do sistema incluindo locale, upload de arquivos e configurações de email',
    security: [{ cookieAuth: [] }],
    body: AdministratorSettingUpdateValidator,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'MCP_API_URL_MASTER_ONLY',
          'NOT_A_WORKSPACE_MEMBER',
          'REPOSITORY_CATALOG_MASTER_ONLY',
          'SESSION_SCOPE_FORBIDDEN',
          'STORAGE_SETTINGS_MASTER_ONLY',
          'TEMPLATE_INSTALLATION_ONLY',
          'TEMPLATE_SETTINGS_MASTER_ONLY',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_SETTINGS`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Apenas MASTER pode alterar o armazenamento · Apenas MASTER pode alterar o endereço da API usado pelo MCP · Apenas MASTER pode publicar o catálogo de apps · Apenas MASTER pode alterar o template · O tema é da instalação: troque-o fora de um ambiente.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'MODEL_VALIDATION',
          'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
          'STORAGE_NOT_READY',
          'TEMPLATE_UNKNOWN',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Informe a credencial de novo ao trocar o endereço · Template não encontrado · Não foi possível acessar o armazenamento com essa configuração. Confira endpoint, região, bucket e credenciais.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_SETTING_UPDATE_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao atualizar configurações.',
        },
      ),
    },
  },

  'PUT /setup/step/database': {
    tags: ['Configuração Inicial'],
    summary: 'Escolher o banco das tabelas de dados no setup wizard',
    description:
      'Define se as tabelas criadas no low-code vivem no MongoDB ou no PostgreSQL. Etapa 3 do setup wizard. A escolha é única: não pode ser alterada depois. Postgres só é aceito quando o servidor tem DATA_POSTGRES_URL configurada.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitDatabaseValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
          dataDriver: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['DATA_DRIVER_ALREADY_CHOSEN', 'SETUP_ALREADY_COMPLETED'],
        {
          description:
            'Conflito com o estado atual. O banco das tabelas de dados já foi escolhido nesta instalação e não pode ser alterado · O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['DATA_DRIVER_UNAVAILABLE', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Postgres não está disponível nesta instalação: configure DATA_POSTGRES_URL no servidor antes de escolhê-lo.',
        },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_DATABASE_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao salvar etapa do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['DATA_DRIVER_UNREACHABLE', 'RATE_LIMITER_UNAVAILABLE'],
        {
          description:
            'Serviço indisponível. Limitador de taxa indisponível · O banco das tabelas de dados não respondeu.',
        },
      ),
    },
  },

  'PUT /setup/step/email': {
    tags: ['Configuração Inicial'],
    summary: 'Configurar provedor de email SMTP no setup wizard',
    description:
      'Define as credenciais SMTP para envio de emails. Etapa 8 (final) do setup wizard. Todos os campos são opcionais.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitEmailValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SETUP_ALREADY_COMPLETED'],
        {
          description: 'Conflito com o estado atual. O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_EMAIL_ERROR'],
        { description: 'Erro interno do servidor. Falha ao finalizar setup.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /setup/step/logos': {
    tags: ['Configuração Inicial'],
    summary: 'Configurar logos do sistema no setup wizard',
    description:
      'Define as URLs dos logos pequeno e grande. Etapa 5 do setup wizard.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitLogosValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SETUP_ALREADY_COMPLETED'],
        {
          description: 'Conflito com o estado atual. O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_LOGOS_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao salvar etapa do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /setup/step/name': {
    tags: ['Configuração Inicial'],
    summary: 'Configurar nome do sistema e locale no setup wizard',
    description:
      'Define o nome do sistema e o idioma. Etapa 2 do setup wizard.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitNameValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
          defaultWorkspace: { type: 'string', nullable: true },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SETUP_ALREADY_COMPLETED'],
        {
          description: 'Conflito com o estado atual. O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_NAME_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao salvar etapa do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /setup/step/paging': {
    tags: ['Configuração Inicial'],
    summary: 'Configurar paginação e templates de clone no setup wizard',
    description:
      'Define itens por página e tabelas disponíveis para clone. Etapa 7 do setup wizard.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitPagingValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SETUP_ALREADY_COMPLETED'],
        {
          description: 'Conflito com o estado atual. O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_PAGING_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao salvar etapa do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /setup/step/storage': {
    tags: ['Configuração Inicial'],
    summary: 'Configurar driver de armazenamento no setup wizard',
    description:
      'Define o driver de armazenamento (local ou S3) e credenciais. Etapa 4 do setup wizard.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitStorageValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SETUP_ALREADY_COMPLETED'],
        {
          description: 'Conflito com o estado atual. O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_STORAGE_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao salvar etapa do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /setup/step/upload': {
    tags: ['Configuração Inicial'],
    summary: 'Configurar limites de upload no setup wizard',
    description:
      'Define tamanho máximo, extensões aceitas e máximo de arquivos por upload. Etapa 6 do setup wizard.',
    security: [{ cookieAuth: [] }],
    body: SetupStepSubmitUploadValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          completed: { type: 'boolean' },
          currentStep: {},
          hasAdmin: { type: 'boolean' },
          steps: {},
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'SETUP_SECRET_REQUIRED',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige um destes papéis: MASTER. Segredo de bootstrap ausente ou inválido · Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['ROUTE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Rota não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        ['SETUP_ALREADY_COMPLETED'],
        {
          description: 'Conflito com o estado atual. O setup já foi concluído.',
        },
      ),
      412: OpenApiResponse.buildErrorResponse(412, ['SETUP_WRONG_STEP'], {
        description: 'Pré-condição não satisfeita. Etapa incorreta do setup.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'SETUP_STEP_SUBMIT_UPLOAD_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao salvar etapa do setup.',
        },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /storage/uploads/{uploadId}/parts/{partNumber}': {
    tags: ['Armazenamento'],
    summary: 'Enviar parte de um upload (armazenamento local)',
    description:
      'Destino de uma URL pré-assinada emitida pelo driver local. O corpo é o binário cru da parte. Não usa JWT: a assinatura HMAC da própria URL é a autorização, como numa URL pré-assinada de S3. Com o driver S3 esta rota não existe do ponto de vista do cliente — as URLs apontam para o bucket.',
    params: WorkspaceFileReceivePartValidator,
    response: {
      200: {
        type: 'object',
        properties: {
          partNumber: { type: 'number' },
          eTag: { type: 'string' },
          size: { type: 'number' },
        },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['FILE_UPLOAD_PART_ERROR', 'INVALID_ID'],
        {
          description: 'Requisição inválida. Não foi possível gravar a parte.',
        },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FILE_UPLOAD_URL_INVALID'],
        {
          description:
            'Proibido - Permissão insuficiente. URL de upload inválida ou expirada.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      429: OpenApiResponse.buildErrorResponse(429, ['TOO_MANY_REQUESTS'], {
        description: 'Falha. Muitas tentativas. Tente novamente mais tarde.',
      }),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FILE_RECEIVE_PART_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      503: OpenApiResponse.buildErrorResponse(
        503,
        ['RATE_LIMITER_UNAVAILABLE'],
        {
          description: 'Serviço indisponível. Limitador de taxa indisponível.',
        },
      ),
    },
  },

  'PUT /tables/{slug}': {
    tags: ['Tabelas'],
    summary: 'Atualizar tabela',
    description:
      'Atualiza uma tabela existente: nome, estilo, permissões (binding por ação), convidados, dono, ordenação de campos e layout. Renomear o slug propaga para a coleção dinâmica e campos de relacionamento.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceTableUpdateValidator.shape.params,
    body: WorkspaceTableUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/tables/update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWNER_CHANGE_FORBIDDEN',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Apenas o dono atual ou um administrador pode trocar o dono da tabela.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['TABLE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Tabela não encontrada.',
      }),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
          'TABLE_ALREADY_EXISTS',
        ],
        {
          description:
            'Conflito com o estado atual. Tabela já existe · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'GOOGLE_DRIVE_MAPPING_INCOMPATIBLE',
          'INVALID_TABLE_SLUG',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Um dos campos escolhidos não aceita esse metadado do Google Drive.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_TABLE_UPDATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/fields/{_id}': {
    tags: ['Campos'],
    summary: 'Atualizar campo',
    description:
      'Atualiza um campo existente em uma tabela. Em campos não-nativos o `slug` (chave técnica/url) é editável e, ao mudar, renomeia os dados armazenados. Campos nativos têm slug fixo e só aceitam o `label`.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldUpdateValidator.shape.params,
    body: WorkspaceFieldUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/fields/update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_SLUG',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_TABLE_SLUG',
          'RELATIONSHIP_CONFIG_MISSING',
          'RELATIONSHIP_IN_FIELD_GROUP',
          'RELATIONSHIP_NESTED',
          'RELATIONSHIP_NOT_MATERIALIZED',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela inválida · Slug inválido · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo · Relacionamento não pode apontar para uma tabela de grupo · Relacionamento não pode ficar dentro de um grupo de campos · Configuração de relacionamento ausente · Campo de relacionamento ainda não materializado.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NATIVE_FIELD_CANNOT_BE_TRASHED',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campos nativos não podem ser enviados para a lixeira · Campo está bloqueado e não pode ser atualizado.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'FIELD_NOT_FOUND',
          'RELATIONSHIP_DEFINITION_NOT_FOUND',
          'RELATIONSHIP_TARGET_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Tabela alvo do relacionamento não encontrada · Definição de relacionamento não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'DROPDOWN_OPTION_ALREADY_EXISTS',
          'FIELD_ALREADY_EXIST',
          'FIELD_PASSWORD_HAS_VALUES',
          'FIELD_SLUG_IN_TRASH',
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'FIELD_UNIQUE_CONFLICT',
          'LAST_ACTIVE_FIELD',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Último campo ativo, não pode ser enviado para a lixeira · Campo já existe · Existe um campo com este nome na lixeira. Restaure-o ou exclua-o de vez. · Opções do dropdown não podem ter nomes duplicados · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        [
          'INVALID_FIELD_SLUG',
          'INVALID_FIELD_VALIDATION',
          'MODEL_VALIDATION',
          'VALIDATION_ERROR',
        ],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Regra de validação não se aplica a este tipo de campo · Slug de campo é obrigatório.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_UPDATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/fields/{_id}/category/{categoryId}/permissions': {
    tags: ['Campos'],
    summary: 'Permissões da pasta',
    description:
      'Quem vê (`VIEW_ROW`) e quem edita (`UPDATE_ROW`) os itens de uma pasta do layout Documentos. Ação ausente ou `null` herda da pasta pai; um item fica visível se alguma das pastas dele libera. O dono da tabela e quem tem privilégio passam direto. Pede UPDATE_TABLE, como as permissões da tabela.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldCategoryPermissionsValidator.shape.params,
    body: WorkspaceFieldCategoryPermissionsValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { field: {} },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_FIELD_TYPE',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo não é do tipo CATEGORY · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_TABLE` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['CATEGORY_NOT_FOUND', 'FIELD_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Campo não encontrado · Categoria não encontrada.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_CATEGORY_PERMISSIONS_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/groups/{groupSlug}/fields/{fieldId}': {
    tags: ['Campos de Grupo'],
    summary: 'Atualizar campo do grupo',
    description:
      'Atualiza um campo existente dentro de um FIELD_GROUP. Alterar o name muda apenas o título de exibição. Alterações no slug de campos de grupo estão atualmente bloqueadas para proteger os dados aninhados existentes.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceFieldGroupUpdateValidator.shape.params,
    body: WorkspaceFieldGroupUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/field-groups/update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
          'INVALID_FIELD_SLUG',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'INVALID_TABLE_SLUG',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Tabela inválida · Este tipo de campo não é permitido dentro de um grupo · Slug inválido · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FIELD_LOCKED',
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NATIVE_FIELD_CANNOT_BE_TRASHED',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Campos nativos não podem ser enviados para a lixeira · Campo está bloqueado e não pode ser atualizado.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FIELD_NOT_FOUND', 'GROUP_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Grupo não encontrado · Campo não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'DROPDOWN_OPTION_ALREADY_EXISTS',
          'FIELD_ALREADY_EXIST',
          'FIELD_PASSWORD_HAS_VALUES',
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'FIELD_UNIQUE_CONFLICT',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Campo já existe no grupo · Opções do dropdown não podem ter nomes duplicados · Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['INVALID_FIELD_VALIDATION', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description:
            'Payload recusado pela validação. Requisição inválida · Regra de validação não se aplica a este tipo de campo.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_FIELD_GROUP_UPDATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/relationships/{id}': {
    tags: ['Relacionamentos'],
    summary: 'Atualizar relacionamento',
    description: 'Atualiza name, endpoints (source/target) ou onDelete.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRelationshipUpdateValidator.shape.params,
    body: WorkspaceRelationshipUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/relationships/update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_ENDPOINT_MISMATCH',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · O relacionamento precisa ter uma ponta na tabela da rota · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_FIELD` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'RELATIONSHIP_ENDPOINT_NOT_FOUND',
          'RELATIONSHIP_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Relacionamento não encontrado · Tabela ou campo do relacionamento não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_RELATIONSHIP_UPDATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/rows/{_id}': {
    tags: ['Registros'],
    summary: 'Atualizar registro',
    description:
      'Atualiza um registro existente em uma tabela com schema dinâmico baseado nos campos da tabela. Permite atualização parcial (campos não enviados mantêm o valor atual).',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowUpdateValidator.shape.params,
    body: WorkspaceRowUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/rows/update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'OWN_ROW_ONLY',
          'ROW_WRITE_RESTRICTED',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `UPDATE_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Você só pode editar os seus próprios registros.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'UPDATE_ROW_TABLE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/rows/{_id}/favorite': {
    tags: ['Registros'],
    summary: 'Marcar ou desmarcar favorito',
    description:
      'Marca (`favorite: true`) ou desmarca o registro como favorito de quem está logado. A marca é por usuário e alimenta a pasta virtual "Favoritos" do layout Documentos (`?favorites=true` na listagem).',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowFavoriteValidator.shape.params,
    body: WorkspaceRowFavoriteValidator.shape.body,
    response: {
      200: {
        type: 'object',
        properties: { favorite: { type: 'boolean' } },
        additionalProperties: true,
      },
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FAVORITE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/rows/{_id}/forum/messages/{messageId}': {
    tags: ['Registros'],
    summary: 'Atualiza a própria mensagem de fórum no canal (registro)',
    description:
      'Edita uma mensagem existente do registro de uma tabela com estilo FORUM. Apenas o autor da mensagem pode editá-la. Apenas novos mencionados são notificados.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowForumMessageUpdateValidator.shape.params,
    body: WorkspaceRowForumMessageUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('workspace/rows/forum-message-update'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FORUM_ATTACHMENT_INVALID',
          'FORUM_MESSAGES_FIELD_NOT_FOUND',
          'FORUM_MESSAGE_EMPTY',
          'FORUM_TABLE_REQUIRED',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · A mensagem precisa ter texto ou anexo · Anexo inválido: envie apenas arquivos deste ambiente · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo · Este recurso existe apenas em tabelas de fórum · Campo de mensagens do fórum não encontrado.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'FORUM_CHANNEL_ACCESS_DENIED',
          'FORUM_MESSAGE_AUTHOR_REQUIRED',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Sem permissão para editar mensagens neste canal · Apenas o autor pode editar esta mensagem.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['FORUM_MESSAGE_NOT_FOUND', 'ROW_NOT_FOUND', 'TABLE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Mensagem não encontrada · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FORUM_MESSAGE_UPDATE_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tables/{slug}/rows/{_id}/forum/messages/{messageId}/mention-read': {
    tags: ['Registros'],
    summary: 'Marca menção de fórum como lida',
    description:
      'Marca a menção do usuário em uma mensagem de fórum como lida. O usuário deve ter sido mencionado na mensagem.',
    security: [{ cookieAuth: [] }],
    params: WorkspaceRowForumMessageMentionReadValidator,
    response: {
      200: OpenApiResponse.detail('workspace/rows/forum-message-mention-read'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        [
          'FORUM_MENTION_READ_FIELD_NOT_FOUND',
          'FORUM_MESSAGES_FIELD_NOT_FOUND',
          'FORUM_TABLE_REQUIRED',
          'INVALID_ID',
          'INVALID_PARAMETERS',
          'RELATIONSHIP_SELF_LINK',
          'ROW_VALUE_REQUIRED',
          'ROW_VALUE_TYPE_MISMATCH',
          'TABLE_REQUIRED',
        ],
        {
          description:
            'Requisição inválida. Parâmetros inválidos · Tabela é obrigatória para esta ação · Campo de menções lidas não existe no modelo do fórum · Campo obrigatório sem valor · Valor incompatível com o tipo do campo · Um registro não pode se vincular a si mesmo · Este recurso existe apenas em tabelas de fórum · Campo de mensagens do fórum não encontrado.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'FORUM_CHANNEL_ACCESS_DENIED',
          'INSUFFICIENT_PERMISSIONS',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'USER_NOT_ACTIVE',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a permissão `VIEW_ROW` na tabela. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Usuário não encontrado · Usuário não está ativo · Você não tem permissão para esta ação · Sem permissão para acessar este canal.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        [
          'FORUM_MENTION_NOT_FOUND',
          'FORUM_MESSAGE_NOT_FOUND',
          'ROW_NOT_FOUND',
          'TABLE_NOT_FOUND',
        ],
        {
          description:
            'Recurso não encontrado. Tabela não encontrada · Mensagem não encontrada · Você não foi mencionado nesta mensagem · Registro não encontrado.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(
        409,
        [
          'FIELD_TYPE_CHANGE_INCOMPATIBLE',
          'RELATIONSHIP_LINK_DUPLICATE',
          'RELATIONSHIP_RESTRICT',
          'RELATIONSHIP_SOURCE_LIMIT',
          'RELATIONSHIP_SOURCE_MAX',
          'RELATIONSHIP_TARGET_LIMIT',
          'RELATIONSHIP_TARGET_MAX',
          'ROW_UNIQUE_VIOLATION',
        ],
        {
          description:
            'Conflito com o estado atual. Já existe um registro com este valor · A operação viola um relacionamento: existe registro vinculado ou o alvo não existe · Vínculo já existe · Este lado não aceita múltiplos vínculos · Limite máximo de vínculos atingido neste lado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        {
          description: 'Payload recusado pela validação. Requisição inválida.',
        },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['SERVER_ERROR', 'WORKSPACE_ROW_FORUM_MESSAGE_MENTION_READ_ERROR'],
        { description: 'Erro interno do servidor.' },
      ),
      501: OpenApiResponse.buildErrorResponse(
        501,
        ['PG_UNSUPPORTED_OPERATOR', 'PG_UNSUPPORTED_PATH'],
        { description: 'Falha.' },
      ),
    },
  },

  'PUT /tools/bpm-modeler/{_id}': {
    tags: ['Tools'],
    summary: 'Atualizar processo BPM',
    description: 'Troca título e XML; os elementos mapeados ficam como estão.',
    security: [{ cookieAuth: [] }],
    params: BpmProcessUpdateValidator.shape.params,
    body: BpmProcessUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.detail('core/tools/bpm-modeler/processes/update'),
      400: OpenApiResponse.buildErrorResponse(400, ['INVALID_ID'], {
        description: 'Requisição inválida.',
      }),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        ['FORBIDDEN', 'NOT_A_WORKSPACE_MEMBER', 'SESSION_SCOPE_FORBIDDEN'],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `USE_BPM_MODELER`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['BPM_PROCESS_NOT_FOUND', 'EXTENSION_NOT_ACTIVE'],
        {
          description:
            'Recurso não encontrado. Extensão não encontrada ou inativa · Processo não encontrado.',
        },
      ),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['BPM_XML_INVALID', 'MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['BPM_PROCESS_UPDATE_ERROR', 'SERVER_ERROR'],
        {
          description: 'Erro interno do servidor. Erro ao atualizar processo.',
        },
      ),
    },
  },

  'PUT /workspaces/{_id}': {
    tags: ['Workspaces'],
    summary: 'Atualizar ambiente',
    description:
      'Renomeia o workspace. O identificador não muda: ele nomeia o database e o prefixo dos arquivos já gravados.',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceUpdateValidator.shape.params,
    body: AdministratorWorkspaceUpdateValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_TARGET_MISSING'],
        { description: 'Requisição inválida. Ambiente não informado.' },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(404, ['WORKSPACE_NOT_FOUND'], {
        description: 'Recurso não encontrado. Workspace não encontrado.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_UPDATE_ERROR', 'SERVER_ERROR'],
        {
          description: 'Erro interno do servidor. Erro ao atualizar workspace.',
        },
      ),
    },
  },

  'PUT /workspaces/{_id}/members/{userId}': {
    tags: ['Workspaces'],
    summary: 'Atualizar grupos do membro',
    security: [{ cookieAuth: [] }],
    params: AdministratorWorkspaceMemberUpdateGroupsValidator.shape.params,
    body: AdministratorWorkspaceMemberUpdateGroupsValidator.shape.body,
    response: {
      200: OpenApiResponse.open('Sucesso'),
      400: OpenApiResponse.buildErrorResponse(
        400,
        ['INVALID_ID', 'WORKSPACE_GROUP_MISMATCH', 'WORKSPACE_TARGET_MISSING'],
        {
          description:
            'Requisição inválida. Ambiente não informado · Um ou mais grupos não pertencem a este workspace.',
        },
      ),
      401: OpenApiResponse.buildErrorResponse(
        401,
        ['AUTHENTICATION_REQUIRED'],
        { description: 'Não autorizado - Autenticação necessária.' },
      ),
      403: OpenApiResponse.buildErrorResponse(
        403,
        [
          'CANNOT_GRANT_UNHELD_PERMISSION',
          'FORBIDDEN',
          'NOT_A_WORKSPACE_MEMBER',
          'SESSION_SCOPE_FORBIDDEN',
          'WORKSPACE_TARGET_MISMATCH',
        ],
        {
          description:
            'Proibido - Permissão insuficiente. Exige a capacidade `MANAGE_WORKSPACE`. Esta sessão não autoriza esta operação · Você não é membro deste workspace · Permissão insuficiente para esta operação · Este ambiente não é o ambiente ativo · Você não pode conceder uma permissão que não possui.',
        },
      ),
      404: OpenApiResponse.buildErrorResponse(
        404,
        ['WORKSPACE_MEMBER_NOT_FOUND', 'WORKSPACE_NOT_FOUND'],
        {
          description:
            'Recurso não encontrado. Workspace não encontrado · Membro não encontrado neste workspace.',
        },
      ),
      409: OpenApiResponse.buildErrorResponse(409, ['WORKSPACE_LAST_ADMIN'], {
        description:
          'Conflito com o estado atual. Não é possível rebaixar o último administrador do workspace.',
      }),
      422: OpenApiResponse.buildErrorResponse(
        422,
        ['MODEL_VALIDATION', 'VALIDATION_ERROR'],
        { description: 'Payload recusado pela validação.' },
      ),
      500: OpenApiResponse.buildErrorResponse(
        500,
        ['ADMINISTRATOR_WORKSPACE_MEMBER_UPDATE_GROUPS_ERROR', 'SERVER_ERROR'],
        {
          description:
            'Erro interno do servidor. Erro ao atualizar grupos do membro.',
        },
      ),
    },
  },
}

export const ERROR_SCHEMAS: ReadonlyArray<SchemaObject> = [
  OpenApiResponse.errorSchema(400, [
    'API_KEY_NOT_CONFIGURED',
    'API_NOT_CONFIGURED',
    'API_URL_REJECTED',
    'DOCUMENT_TYPE_ID_REQUIRED',
    'DOCUMENT_TYPE_NOT_FOUND',
    'DOC_FILE_EMPTY',
    'DOC_FILE_TOO_LARGE',
    'DOC_FILE_TYPE_UNSUPPORTED',
    'FILE_REQUIRED',
    'INVALID_ID',
  ]),
  OpenApiResponse.errorSchema(400, [
    'ARCHIVE_EMPTY',
    'ARCHIVE_EMPTY_FILE',
    'ARCHIVE_EXTENSION_INVALID',
    'ARCHIVE_FILE_REQUIRED',
    'ARCHIVE_INVALID',
    'ARCHIVE_TOO_MANY_FILES',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'ARCHIVE_EMPTY',
    'ARCHIVE_INVALID',
    'ARCHIVE_TOO_MANY_FILES',
    'DATA_TABLE_IDENTITY_MISSING',
    'IMPORT_ARCHIVE_FILE_MISSING',
    'IMPORT_ARCHIVE_PACKAGE_INVALID',
    'IMPORT_TABLES_NOT_FOUND',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_PLATFORM',
    'INVALID_TABLE_SLUG',
    'OWNER_ID_REQUIRED',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'STRUCTURE_REQUIRED',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CASCADE_RELATIONSHIP_MISMATCH',
    'FIELD_MUST_BE_RELATIONSHIP',
    'INVALID_CHILD_FIELD',
    'INVALID_FILTER_FIELD',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_PARENT_FIELD',
    'RELATIONSHIP_NOT_CONFIGURED',
    'SOURCE_TABLE_MISMATCH',
    'TABLE_REQUIRED',
    'UNSUPPORTED_CHILD_FIELD_TYPE',
    'UNSUPPORTED_FILTER_FIELD_TYPE',
    'UNSUPPORTED_PARENT_FIELD_TYPE',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CATEGORY_MOVE_INTO_ITSELF',
    'INVALID_FIELD_TYPE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CHAT_FILE_MISSING',
    'CHAT_FILE_PDF_ERROR',
    'CHAT_FILE_TOO_LARGE',
    'CHAT_FILE_TYPE_MISMATCH',
    'CHAT_FILE_TYPE_UNSUPPORTED',
    'INVALID_ID',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CIRCULAR_REFERENCE',
    'EXTENSION_NOT_ACTIVE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CLIENT_IP_UNRESOLVED',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'IP_FIELD_NOT_FOUND',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CONDITIONAL_FIELD_RULE_CONFLICT',
    'CONDITIONAL_FIELD_SOURCE_AS_TARGET',
    'CONDITIONAL_FIELD_SOURCE_MISMATCH',
    'CONDITIONAL_FIELD_SOURCE_NOT_FOUND',
    'CONDITIONAL_FIELD_SOURCE_VALUE_NOT_FOUND',
    'CONDITIONAL_FIELD_TARGET_NOT_FOUND',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'CONFIRM_REQUIRED',
    'INVALID_ID',
    'NO_FILES_TO_CLEANUP',
  ]),
  OpenApiResponse.errorSchema(400, [
    'DATA_TABLE_IDENTITY_MISSING',
    'DUPLICATE_FIELD_SLUGS',
    'DUPLICATE_MENU_SLUGS',
    'DUPLICATE_TABLE_SLUGS',
    'IMPORT_CONFLICTS',
    'IMPORT_TABLES_NOT_FOUND',
    'INVALID_FIELD_NAME',
    'INVALID_FIELD_SLUG',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_PLATFORM',
    'INVALID_TABLE_SLUG',
    'OWNER_ID_REQUIRED',
    'PACKAGE_TOO_LARGE',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'STRUCTURE_REQUIRED',
    'TABLE_REQUIRED',
    'TABLE_SLUG_ALREADY_EXISTS',
  ]),
  OpenApiResponse.errorSchema(400, [
    'DATA_TABLE_IDENTITY_MISSING',
    'IMPORT_TABLES_NOT_FOUND',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_PLATFORM',
    'INVALID_TABLE_SLUG',
    'OWNER_ID_REQUIRED',
    'RELATIONSHIP_SELF_LINK',
    'REPOSITORY_INVALID_PACKAGE',
    'REPOSITORY_PACKAGE_CARRIES_CODE',
    'REPOSITORY_PACKAGE_URL_REJECTED',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'STRUCTURE_REQUIRED',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'DELIMITER_NOT_DETECTED',
    'EMPTY_FILE',
    'FILE_IMPORT_FILE_MISSING',
    'FILE_TOO_LARGE',
    'INVALID_FILE_EXTENSION',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'LEGACY_XLS_NOT_SUPPORTED',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'DUPLICATE_DOCUMENT_TYPE_ID',
    'INVALID_ID',
  ]),
  OpenApiResponse.errorSchema(400, [
    'EVALUATION_FIELD_NOT_FOUND',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'EXTENSION_NOT_ACTIVE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
  ]),
  OpenApiResponse.errorSchema(400, ['EXTENSION_UNAVAILABLE', 'INVALID_ID']),
  OpenApiResponse.errorSchema(400, [
    'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
    'INVALID_FIELD_SLUG',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_TABLE_SLUG',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
    'INVALID_FIELD_SLUG',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_TABLE_SLUG',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FILE_IMPORT_HEADER_OUT_OF_RANGE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FILE_IMPORT_NO_FIELDS',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FILE_UPLOAD_COMPLETE_ERROR',
    'INVALID_ID',
  ]),
  OpenApiResponse.errorSchema(400, ['FILE_UPLOAD_PART_ERROR', 'INVALID_ID']),
  OpenApiResponse.errorSchema(400, [
    'FILTER_TOO_MANY_VALUES',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FORUM_ATTACHMENT_INVALID',
    'FORUM_MESSAGES_FIELD_NOT_FOUND',
    'FORUM_MESSAGE_EMPTY',
    'FORUM_TABLE_REQUIRED',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FORUM_MENTION_READ_FIELD_NOT_FOUND',
    'FORUM_MESSAGES_FIELD_NOT_FOUND',
    'FORUM_TABLE_REQUIRED',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'FORUM_MESSAGES_FIELD_NOT_FOUND',
    'FORUM_TABLE_REQUIRED',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'GROUP_CYCLE_DETECTED',
    'GROUP_SELF_REFERENCE',
    'INVALID_ID',
    'USER_GROUP_REFERENCE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(400, ['GROUP_NOT_INFORMED', 'INVALID_ID']),
  OpenApiResponse.errorSchema(400, [
    'GUARD_NOT_REGISTERED',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_SCOPE_NOT_APPLICABLE',
  ]),
  OpenApiResponse.errorSchema(400, [
    'IMPORT_CONNECTION_FAILED',
    'IMPORT_DATA_DATABASE_REQUIRED',
    'INVALID_ID',
  ]),
  OpenApiResponse.errorSchema(400, ['IMPORT_DRY_RUN_FAILED']),
  OpenApiResponse.errorSchema(400, [
    'IMPORT_INTROSPECTION_FAILED',
    'INVALID_ID',
  ]),
  OpenApiResponse.errorSchema(400, ['IMPORT_PLAN_INVALID', 'INVALID_ID']),
  OpenApiResponse.errorSchema(400, [
    'IMPORT_PLAN_SOURCE_MISMATCH',
    'INVALID_ID',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_CSV_FILE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_FIELD_SLUG',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_TABLE_SLUG',
    'RELATIONSHIP_CONFIG_MISSING',
    'RELATIONSHIP_IN_FIELD_GROUP',
    'RELATIONSHIP_NESTED',
    'RELATIONSHIP_NOT_MATERIALIZED',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_FIELD_SLUG',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_TABLE_SLUG',
    'RELATIONSHIP_CONFIG_MISSING',
    'RELATIONSHIP_NESTED',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_FIELD_TYPE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_FIELD_TYPE',
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, ['INVALID_ID']),
  OpenApiResponse.errorSchema(400, ['INVALID_ID', 'INVALID_PARAMETERS']),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'INVALID_SCHEMA',
    'INVALID_YAML',
    'OWNER_REQUIRED',
    'RELATIONSHIP_CONFIG_MISSING',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'MISSING_RELATED_TABLES',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
    'TABLE_SLUG_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'OWNER_ID_REQUIRED',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'OWNER_REQUIRED',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'REACTION_FIELD_NOT_FOUND',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_ENDPOINT_MISMATCH',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_REQUIRED',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'RELATIONSHIP_SIDE_MISMATCH',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_PREVIEW_TARGET_REQUIRED',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'SOURCE_TABLE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_REQUIRED',
    'TABLE_SLUG_FIELD_NOT_CONFIGURED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'RELATIONSHIP_SELF_LINK',
    'ROW_VALUE_REQUIRED',
    'ROW_VALUE_TYPE_MISMATCH',
    'TABLE_SCOPE_ALL_NOT_SUPPORTED',
    'TABLE_SCOPE_NOT_APPLICABLE',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'SOURCE_TABLE_MISMATCH',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'INVALID_PARAMETERS',
    'TABLE_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(400, ['INVALID_ID', 'NO_FILES_TO_MIGRATE']),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'USER_GROUP_REFERENCE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(400, [
    'INVALID_ID',
    'WORKSPACE_GROUP_MISMATCH',
    'WORKSPACE_TARGET_MISSING',
  ]),
  OpenApiResponse.errorSchema(400, ['INVALID_ID', 'WORKSPACE_TARGET_MISSING']),
  OpenApiResponse.errorSchema(400, ['INVALID_PARAMETERS', 'TABLE_REQUIRED']),
  OpenApiResponse.errorSchema(401, ['AUTHENTICATION_REQUIRED']),
  OpenApiResponse.errorSchema(401, [
    'AUTHENTICATION_REQUIRED',
    'AUTH_ACCOUNT_NOT_FOUND',
    'INVALID_REFRESH_TOKEN',
    'SESSION_REVOKED',
  ]),
  OpenApiResponse.errorSchema(401, [
    'AUTHENTICATION_REQUIRED',
    'INVALID_CREDENTIALS',
  ]),
  OpenApiResponse.errorSchema(401, ['INVALID_CREDENTIALS', 'USER_INACTIVE']),
  OpenApiResponse.errorSchema(401, [
    'INVALID_REFRESH_TOKEN',
    'MISSING_REFRESH_TOKEN',
    'SESSION_REVOKED',
    'USER_INACTIVE',
  ]),
  OpenApiResponse.errorSchema(401, ['USER_INACTIVE']),
  OpenApiResponse.errorSchema(403, [
    'ACCOUNT_CREDENTIALS_INSTALLATION_ONLY',
    'CANNOT_ASSIGN_PRIVILEGED_GROUP',
    'CANNOT_GRANT_UNHELD_PERMISSION',
    'CANNOT_UPDATE_PRIVILEGED_USER',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'ACCOUNT_REMOVAL_INSTALLATION_ONLY',
    'CANNOT_DELETE_MASTER',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'ACCOUNT_REMOVAL_INSTALLATION_ONLY',
    'CANNOT_TRASH_MASTER',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'BPM_TABLE_METHODS_FORBIDDEN',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CANNOT_ASSIGN_PRIVILEGED_GROUP',
    'CANNOT_GRANT_UNHELD_PERMISSION',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CANNOT_EDIT_OWN_GROUP',
    'CANNOT_GRANT_UNHELD_PERMISSION',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'SYSTEM_GROUP_PROTECTED',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CANNOT_GRANT_UNHELD_PERMISSION',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'SYSTEM_GROUP_PROTECTED',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CANNOT_GRANT_UNHELD_PERMISSION',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'WORKSPACE_TARGET_MISMATCH',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CANNOT_RESTORE_PRIVILEGED',
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CONFIRMATION_REQUIRED',
    'FIELD_NOT_REORDERABLE',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'OWN_ROW_ONLY',
    'ROW_WRITE_RESTRICTED',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'CUSTOM_DROPDOWN_OPTIONS_DISABLED',
    'FIELD_LOCKED',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'EXTENSION_NOT_IN_TABLE_SCOPE',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'OWN_ROW_ONLY',
    'ROW_WRITE_RESTRICTED',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FIELD_LOCKED',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NATIVE_FIELD_CANNOT_BE_DELETED',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FIELD_LOCKED',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NATIVE_FIELD_CANNOT_BE_TRASHED',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FIELD_LOCKED',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FIELD_NOT_REORDERABLE',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, ['FILE_UPLOAD_URL_INVALID']),
  OpenApiResponse.errorSchema(403, [
    'FILTER_FIELD_HIDDEN',
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'FORUM_CHANNEL_ACCESS_DENIED',
    'FORUM_MESSAGE_AUTHOR_REQUIRED',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'FORUM_CHANNEL_ACCESS_DENIED',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'GOOGLE_DRIVE_TOKEN_INVALID',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'ROW_WRITE_RESTRICTED',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'GROUP_IS_TRASHED',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'OWN_ROW_ONLY',
    'PERMANENT_DELETE_MASTER_ONLY',
    'ROW_WRITE_RESTRICTED',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'OWN_ROW_ONLY',
    'ROW_WRITE_RESTRICTED',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'OWN_ROW_ONLY',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'OWNER_CHANGE_FORBIDDEN',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'ROW_WRITE_RESTRICTED',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'INSUFFICIENT_PERMISSIONS',
    'USER_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'MCP_API_URL_MASTER_ONLY',
    'NOT_A_WORKSPACE_MEMBER',
    'REPOSITORY_CATALOG_MASTER_ONLY',
    'SESSION_SCOPE_FORBIDDEN',
    'STORAGE_SETTINGS_MASTER_ONLY',
    'TEMPLATE_INSTALLATION_ONLY',
    'TEMPLATE_SETTINGS_MASTER_ONLY',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'PASSWORDS_CHANNEL_ACCESS_DENIED',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'PASSWORDS_CHANNEL_MEMBER_REQUIRED',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'PASSWORDS_CHANNEL_OWNER_REQUIRED',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'SETUP_SECRET_REQUIRED',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'SYSTEM_GROUP_PROTECTED',
  ]),
  OpenApiResponse.errorSchema(403, [
    'FORBIDDEN',
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'WORKSPACE_TARGET_MISMATCH',
  ]),
  OpenApiResponse.errorSchema(403, [
    'NOT_A_WORKSPACE_MEMBER',
    'RECOVERY_CODE_NOT_VALIDATED',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, [
    'NOT_A_WORKSPACE_MEMBER',
    'SESSION_SCOPE_FORBIDDEN',
    'STATIC_NAME_FORBIDDEN',
  ]),
  OpenApiResponse.errorSchema(403, ['SETUP_SECRET_REQUIRED']),
  OpenApiResponse.errorSchema(404, [
    'BPM_PROCESS_NOT_FOUND',
    'BPM_TABLE_NOT_FOUND',
    'EXTENSION_NOT_ACTIVE',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'BPM_PROCESS_NOT_FOUND',
    'EXTENSION_NOT_ACTIVE',
  ]),
  OpenApiResponse.errorSchema(404, [
    'CATEGORY_NOT_FOUND',
    'FIELD_NOT_FOUND',
    'PARENT_CATEGORY_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'CATEGORY_NOT_FOUND',
    'FIELD_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['CSV_IMPORT_NOT_FOUND', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['ERROR_LOG_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['EXTENSION_NOT_ACTIVE']),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'FIELD_NOT_FOUND',
    'SOURCE_TABLE_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'IMPORT_CONNECTION_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'IMPORT_CONNECTION_NOT_FOUND',
    'IMPORT_SOURCE_TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'IMPORT_CONNECTION_NOT_FOUND',
    'IMPORT_SOURCE_TABLE_NOT_FOUND',
    'IMPORT_TARGET_TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'IMPORT_JOB_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'IMPORT_PLAN_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'IMPORT_PLAN_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['EXTENSION_NOT_ACTIVE', 'JOB_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'PASSWORDS_CHANNEL_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'PASSWORDS_CHANNEL_NOT_FOUND',
    'PASSWORDS_ENTRY_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'REPOSITORY_APP_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'REPOSITORY_CATALOG_NOT_PUBLISHED',
    'REPOSITORY_CATALOG_TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_ACTIVE',
    'SOURCE_TABLE_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['EXTENSION_NOT_ACTIVE', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['EXTENSION_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_FOUND',
    'MENU_NOT_FOUND',
    'PARENT_MENU_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'EXTENSION_NOT_FOUND',
    'PARENT_MENU_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['EXTENSION_NOT_FOUND', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'FILE_VERSION_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'GROUP_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'PARENT_CATEGORY_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'RELATIONSHIP_DEFINITION_NOT_FOUND',
    'RELATIONSHIP_TARGET_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'RELATIONSHIP_TARGET_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'RESOURCE_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
    'TOOL_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FIELD_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['FIELD_NOT_FOUND', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'FILE_IMPORT_COLUMN_NOT_FOUND',
    'FILE_IMPORT_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FILE_IMPORT_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['FILE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['FILE_UPLOAD_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'FORUM_MENTION_NOT_FOUND',
    'FORUM_MESSAGE_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'FORUM_MESSAGE_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['GROUP_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'GROUP_NOT_FOUND',
    'ITEM_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'GROUP_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['GROUP_NOT_FOUND', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['GROUP_NOT_FOUND', 'USER_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['LOGGER_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['MENU_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['NOTIFICATION_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['PAGE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'RELATIONSHIP_ENDPOINT_NOT_FOUND',
    'RELATIONSHIP_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'RELATIONSHIP_ENDPOINT_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'RELATIONSHIP_FIELD_NOT_FOUND',
    'RELATIONSHIP_NOT_FOUND',
    'ROW_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'RELATIONSHIP_LINK_NOT_FOUND',
    'RELATIONSHIP_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'RELATIONSHIP_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, [
    'RELATIONSHIP_TARGET_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['RESOURCE_NOT_FOUND', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['ROUTE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'ROW_FILE_BATCH_NOT_FOUND',
    'TABLE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['ROW_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['ROW_NOT_FOUND', 'TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['STORAGE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['TABLE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['TEMPLATE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['USER_GROUP_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'USER_METADATA_FIELD_NOT_FOUND',
    'USER_METADATA_GROUP_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['USER_METADATA_GROUP_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['USER_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['USER_NOT_FOUND', 'WORKSPACE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['VALIDATION_TOKEN_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, ['WORKSPACE_CLONE_SOURCE_NOT_FOUND']),
  OpenApiResponse.errorSchema(404, [
    'WORKSPACE_MEMBER_NOT_FOUND',
    'WORKSPACE_NOT_FOUND',
  ]),
  OpenApiResponse.errorSchema(404, ['WORKSPACE_NOT_FOUND']),
  OpenApiResponse.errorSchema(409, [
    'CANNOT_DEACTIVATE_SELF',
    'USER_ALREADY_EXISTS',
    'WORKSPACE_MEMBER_GROUPS_READONLY',
  ]),
  OpenApiResponse.errorSchema(409, ['CANNOT_DELETE_SELF']),
  OpenApiResponse.errorSchema(409, [
    'CANNOT_DELETE_SELF',
    'OWNER_OF_TABLES',
    'USER_NOT_ARCHIVED',
  ]),
  OpenApiResponse.errorSchema(409, ['CANNOT_TRASH_SELF']),
  OpenApiResponse.errorSchema(409, [
    'CANNOT_TRASH_SELF',
    'USER_ALREADY_ARCHIVED',
  ]),
  OpenApiResponse.errorSchema(409, ['CATEGORY_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, [
    'CATEGORY_ALREADY_EXISTS',
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'CLEANUP_NOT_READY',
    'MIGRATION_ALREADY_RUNNING',
  ]),
  OpenApiResponse.errorSchema(409, [
    'DATA_DRIVER_ALREADY_CHOSEN',
    'SETUP_ALREADY_COMPLETED',
  ]),
  OpenApiResponse.errorSchema(409, ['DROPDOWN_OPTION_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, [
    'DROPDOWN_OPTION_ALREADY_EXISTS',
    'FIELD_ALREADY_EXIST',
  ]),
  OpenApiResponse.errorSchema(409, [
    'DROPDOWN_OPTION_ALREADY_EXISTS',
    'FIELD_ALREADY_EXIST',
    'FIELD_PASSWORD_HAS_VALUES',
    'FIELD_SLUG_IN_TRASH',
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'FIELD_UNIQUE_CONFLICT',
    'LAST_ACTIVE_FIELD',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'DROPDOWN_OPTION_ALREADY_EXISTS',
    'FIELD_ALREADY_EXIST',
    'FIELD_PASSWORD_HAS_VALUES',
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'FIELD_UNIQUE_CONFLICT',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'DROPDOWN_OPTION_ALREADY_EXISTS',
    'FIELD_ALREADY_EXIST',
    'FIELD_SLUG_IN_TRASH',
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, ['EXTENSION_HAS_TABLE_BINDING']),
  OpenApiResponse.errorSchema(409, ['FIELD_ALREADY_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['FIELD_NOT_ARCHIVED']),
  OpenApiResponse.errorSchema(409, [
    'FIELD_NOT_ARCHIVED',
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'GOOGLE_DRIVE_NOT_CONFIGURED',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'IDEMPOTENCY_KEY_IN_PROGRESS',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_ALREADY_EXISTS',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_DELETE_RESTRICT',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_NOT_ARCHIVED',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_DELETE_RESTRICT',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_ALREADY_ARCHIVED',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_NOT_ARCHIVED',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_NOT_DRAFT',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
  ]),
  OpenApiResponse.errorSchema(409, [
    'FIELD_TYPE_CHANGE_INCOMPATIBLE',
    'RELATIONSHIP_LINK_DUPLICATE',
    'RELATIONSHIP_RESTRICT',
    'RELATIONSHIP_SOURCE_LIMIT',
    'RELATIONSHIP_SOURCE_MAX',
    'RELATIONSHIP_TARGET_LIMIT',
    'RELATIONSHIP_TARGET_MAX',
    'ROW_UNIQUE_VIOLATION',
    'TABLE_ALREADY_EXISTS',
  ]),
  OpenApiResponse.errorSchema(409, ['FILE_IMPORT_DUPLICATED_FIELD']),
  OpenApiResponse.errorSchema(409, ['GROUP_EXISTS']),
  OpenApiResponse.errorSchema(409, [
    'GROUP_HAS_USERS',
    'USER_GROUP_ALREADY_ARCHIVED',
  ]),
  OpenApiResponse.errorSchema(409, [
    'GROUP_HAS_USERS',
    'USER_GROUP_NOT_ARCHIVED',
  ]),
  OpenApiResponse.errorSchema(409, [
    'MASTER_ALREADY_EXISTS',
    'SETUP_ADMIN_IN_PROGRESS',
    'SETUP_ALREADY_COMPLETED',
    'USER_ALREADY_EXISTS',
  ]),
  OpenApiResponse.errorSchema(409, ['MENU_ALREADY_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['MENU_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, [
    'MENU_ALREADY_EXISTS',
    'MENU_NOT_ARCHIVED',
    'PARENT_MENU_TRASHED',
  ]),
  OpenApiResponse.errorSchema(409, [
    'MENU_ALREADY_EXISTS',
    'SEPARATOR_HAS_CHILDREN',
  ]),
  OpenApiResponse.errorSchema(409, ['MENU_HAS_CHILDREN', 'MENU_NOT_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['MIGRATION_ALREADY_RUNNING']),
  OpenApiResponse.errorSchema(409, ['MULTI_ACCOUNT_LIMIT_REACHED']),
  OpenApiResponse.errorSchema(409, ['SETUP_ALREADY_COMPLETED']),
  OpenApiResponse.errorSchema(409, [
    'SLUG_ALREADY_ACTIVE',
    'TABLE_NOT_ARCHIVED',
  ]),
  OpenApiResponse.errorSchema(409, ['STORAGE_IN_USE']),
  OpenApiResponse.errorSchema(409, ['TABLE_ALREADY_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['TABLE_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, ['TABLE_NOT_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['USER_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, [
    'USER_ALREADY_EXISTS',
    'VALIDATION_TOKEN_ALREADY_USED',
  ]),
  OpenApiResponse.errorSchema(409, ['USER_GROUP_NOT_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['USER_METADATA_FIELD_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, ['USER_METADATA_GROUP_ALREADY_EXISTS']),
  OpenApiResponse.errorSchema(409, ['USER_NOT_ARCHIVED']),
  OpenApiResponse.errorSchema(409, ['VALIDATION_TOKEN_ALREADY_USED']),
  OpenApiResponse.errorSchema(409, [
    'WORKSPACE_ALREADY_ARCHIVED',
    'WORKSPACE_IS_DEFAULT',
  ]),
  OpenApiResponse.errorSchema(409, [
    'WORKSPACE_ALREADY_EXISTS',
    'WORKSPACE_SLUG_TRASHED',
  ]),
  OpenApiResponse.errorSchema(409, [
    'WORKSPACE_IS_DEFAULT',
    'WORKSPACE_NOT_ARCHIVED',
  ]),
  OpenApiResponse.errorSchema(409, ['WORKSPACE_LAST_ADMIN']),
  OpenApiResponse.errorSchema(409, ['WORKSPACE_MEMBER_EXISTS']),
  OpenApiResponse.errorSchema(409, ['WORKSPACE_NOT_ARCHIVED']),
  OpenApiResponse.errorSchema(410, ['FILE_IMPORT_FILE_EXPIRED']),
  OpenApiResponse.errorSchema(410, ['VALIDATION_TOKEN_EXPIRED']),
  OpenApiResponse.errorSchema(412, ['SETUP_WRONG_STEP']),
  OpenApiResponse.errorSchema(413, ['ARCHIVE_TOO_LARGE']),
  OpenApiResponse.errorSchema(413, ['CSV_FILE_TOO_LARGE']),
  OpenApiResponse.errorSchema(413, ['FILE_TOO_LARGE']),
  OpenApiResponse.errorSchema(413, ['IMPORT_ARCHIVE_TOO_LARGE']),
  OpenApiResponse.errorSchema(413, ['REPOSITORY_PACKAGE_TOO_LARGE']),
  OpenApiResponse.errorSchema(422, [
    'AI_ACCESS_TABLE_NOT_KANBAN',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'AI_NOT_CONFIGURED',
    'BPM_XML_INVALID',
    'LLM_INVALID_RESPONSE',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'BPM_SOURCE_TABLE_MISSING',
    'BPM_XML_INVALID',
    'INVALID_FIELD_SLUG',
    'INVALID_TABLE_SLUG',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'BPM_XML_INVALID',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'DATA_DRIVER_UNAVAILABLE',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'EMAIL_CONNECTION_FAILED',
    'EMAIL_PASSWORD_REQUIRED',
    'MODEL_VALIDATION',
    'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'EXPORT_FILES_LIMIT_EXCEEDED',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'EXPORT_LIMIT_EXCEEDED',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'FILE_CONTENT_MISMATCH',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'FILE_EXTENSION_NOT_ALLOWED',
    'FILE_TOO_LARGE',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'FILE_VERSION_STORAGE_UNKNOWN',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'GOOGLE_DRIVE_MAPPING_INCOMPATIBLE',
    'INVALID_TABLE_SLUG',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'GOOGLE_DRIVE_MAPPING_REQUIRED',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'IDEMPOTENCY_KEY_INVALID',
    'MODEL_VALIDATION',
    'ROW_FILE_BATCH_ENTRY_DUPLICATED',
    'ROW_FILE_BATCH_ENTRY_EMPTY',
    'ROW_FILE_BATCH_ENTRY_UNKNOWN',
    'ROW_FILE_BATCH_FILE_FIELD_INVALID',
    'ROW_FILE_BATCH_REQUIRED_FIELDS',
    'ROW_FILE_BATCH_TITLE_FIELD_INVALID',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'IMPORT_FILES_LIMIT_EXCEEDED',
    'INVALID_IMPORT_STRUCTURE',
    'MODEL_VALIDATION',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_FIELD_SLUG',
    'INVALID_FIELD_VALIDATION',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_FIELD_SLUG',
    'INVALID_TABLE_SLUG',
    'MODEL_VALIDATION',
    'SCHEMA_IMPORT_NOTHING_CREATED',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_FIELD_SLUG',
    'INVALID_TABLE_SLUG',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_FIELD_VALIDATION',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_IMPORT_STRUCTURE',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_PARAMETERS',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'INVALID_RAW_DOCUMENT_KEY',
    'MODEL_VALIDATION',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, ['MODEL_VALIDATION']),
  OpenApiResponse.errorSchema(422, [
    'MODEL_VALIDATION',
    'RELATIONSHIP_ORDER_UNSUPPORTED',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'MODEL_VALIDATION',
    'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    'STORAGE_CONNECTION_FAILED',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'MODEL_VALIDATION',
    'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    'STORAGE_NOT_READY',
    'TEMPLATE_UNKNOWN',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'MODEL_VALIDATION',
    'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, [
    'MODEL_VALIDATION',
    'SOURCE_DATA_DRIVER_UNSUPPORTED',
    'VALIDATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(422, ['MODEL_VALIDATION', 'VALIDATION_ERROR']),
  OpenApiResponse.errorSchema(422, ['VALIDATION_ERROR']),
  OpenApiResponse.errorSchema(429, ['TOO_MANY_REQUESTS']),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_NOTIFICATION_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_NOTIFICATION_MARK_ALL_AS_READ_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_NOTIFICATION_MARK_AS_READ_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_NOTIFICATION_PAGINATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_NOTIFICATION_UNREAD_COUNT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_PROFILE_CONFIRM_EMAIL_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_PROFILE_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ACCOUNT_PROFILE_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_AUDIT_LOG_PAGINATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_AUDIT_LOG_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_AUDIT_LOG_STATS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_ERROR_LOG_PAGINATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_ERROR_LOG_RESOLVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_ERROR_LOG_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_ERROR_LOG_STATS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_EXTENSION_ACTIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_EXTENSION_BULK_CONFIGURE_TABLE_SETTINGS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_EXTENSION_CONFIGURE_TABLE_SCOPE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_EXTENSION_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_EXTENSION_TOGGLE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_ARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_BULK_ARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_BULK_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_BULK_UNARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_EXPORT_CSV_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_PAGINATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_PURGE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_REORDER_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_UNARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_MENU_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_PERMISSION_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_SETTING_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_SETTING_TEST_CONNECTION_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_SETTING_TEST_EMAIL_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_SETTING_TEST_STORAGE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_SETTING_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_STORAGE_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_STORAGE_MIGRATION_CLEANUP_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_STORAGE_MIGRATION_START_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_STORAGE_MIGRATION_STATUS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_TEMPLATE_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_ARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_BULK_ARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_BULK_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_BULK_UNARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_BULK_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_EXPORT_CSV_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_BULK_ARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_BULK_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_BULK_UNARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_EXPORT_CSV_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_PAGINATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_PURGE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_GROUP_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_LOOKUP_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_LOOKUP_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_REORDER_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_METADATA_GROUP_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_PAGINATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_PURGE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_UNARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_USER_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_ARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_EXPORT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_GROUP_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_IMPORT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_MEMBER_INVITE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_MEMBER_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_MEMBER_REMOVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_MEMBER_UPDATE_GROUPS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_SET_DEFAULT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_UNARCHIVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'ADMINISTRATOR_WORKSPACE_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_ACCOUNTS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_REFRESH_TOKEN_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_REQUEST_CODE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_RESET_PASSWORD_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_SIGN_IN_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_SIGN_OUT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_SIGN_UP_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_SWITCH_ACCOUNT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'AUTHENTICATION_SESSION_VALIDATE_CODE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['BPM_ANALYZE_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['BPM_APPLY_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'BPM_PROCESS_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'BPM_PROCESS_DELETE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['BPM_PROCESS_LIST_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['BPM_PROCESS_SHOW_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['BPM_PROCESS_TRASH_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'BPM_PROCESS_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['BPM_SUGGEST_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'CASCADE_DROPDOWN_CHILD_OPTIONS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'CASCADE_DROPDOWN_GET_CONFIG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'CASCADE_DROPDOWN_PARENT_OPTIONS_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'CASCADE_DROPDOWN_SAVE_CONFIG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['CLONE_TABLE_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'CONDITIONAL_FIELDS_GET_CONFIG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'CONDITIONAL_FIELDS_RUNTIME_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'CONDITIONAL_FIELDS_UPDATE_CONFIG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['DASHBOARD_STATS_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'DOC_TRANSCRIPTION_CONFIG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'DOC_TRANSCRIPTION_GET_CONFIG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'EXPORT_TABLE_ARCHIVE_ERROR',
    'EXPORT_TABLE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['EXPORT_TABLE_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'GENERATE_TEST_DATA_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['IMPORT_APPLY_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'IMPORT_CONNECTION_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'IMPORT_CONNECTION_SAVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['IMPORT_JOB_REPORT_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['IMPORT_JOB_SHOW_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['IMPORT_PLAN_SAVE_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['IMPORT_PLAN_SHOW_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'IMPORT_SOURCE_TABLE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'IMPORT_SOURCE_TABLES_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'IMPORT_TABLE_ARCHIVE_ERROR',
    'IMPORT_TABLE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'IMPORT_TABLE_ERROR',
    'REPOSITORY_CATALOG_ERROR',
    'REPOSITORY_INSTALL_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['IMPORT_TABLE_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_CHANNEL_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_CHANNEL_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_CHANNEL_REMOVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_CHANNEL_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_ENTRY_CREATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_ENTRY_LIST_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_ENTRY_REMOVE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_ENTRY_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PASSWORDS_ENTRY_UPDATE_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PUBLIC_SETTING_SHOW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PUBLIC_TEMPLATE_FONT_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PUBLIC_TEMPLATE_PREVIEW_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'PUBLIC_TEMPLATE_STYLESHEET_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['REGISTER_IP_ERROR', 'SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'REMOVE_FIELD_FROM_TRASH_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'REMOVE_GROUP_FIELD_FROM_TRASH_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'REMOVE_GROUP_FROM_TRASH_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'REPOSITORY_CATALOG_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SEND_FIELD_TO_TRASH_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SEND_GROUP_FIELD_TO_TRASH_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SEND_GROUP_TO_TRASH_ERROR',
    'SERVER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['SERVER_ERROR']),
  OpenApiResponse.errorSchema(500, ['SERVER_ERROR', 'SETUP_STEP_STATUS_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_ADMIN_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_DATABASE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_EMAIL_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_LOGOS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_NAME_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_PAGING_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_STORAGE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'SETUP_STEP_SUBMIT_UPLOAD_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'TRANSCRIPTION_INTERNAL_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, ['SERVER_ERROR', 'UPDATE_ROW_TABLE_ERROR']),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'UPDATE_ROW_TABLE_ERROR',
    'WORKSPACE_AI_ACCESS_MCP_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'UPDATE_ROW_TABLE_ERROR',
    'WORKSPACE_ROW_BULK_CATEGORY_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'UPDATE_ROW_TABLE_ERROR',
    'WORKSPACE_ROW_BULK_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'UPDATE_ROW_TABLE_ERROR',
    'WORKSPACE_ROW_FILE_VERSION_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'UPDATE_ROW_TABLE_ERROR',
    'WORKSPACE_ROW_FILE_VERSION_RESTORE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_AI_ACCESS_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_AI_ACCESS_LIST_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_AI_ACCESS_REVOKE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_CHAT_FILE_UPLOAD_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_ADD_CATEGORY_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_ADD_DROPDOWN_OPTION_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_CATEGORY_PERMISSIONS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_COPY_CATEGORY_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_DELETE_CATEGORY_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_EDIT_CATEGORY_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_GROUP_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_GROUP_LIST_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_GROUP_SHOW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_GROUP_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_SHOW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_SUGGEST_SLUG_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FIELD_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_BATCH_COMMIT_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_BATCH_STATUS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_BATCH_UPLOAD_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_CHANGES_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_COMPLETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_DOWNLOAD_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_PARTS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_FILE_RECEIVE_PART_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_PAGE_SHOW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_LINK_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_LIST_BY_SIDE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_REORDER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_UNLINK_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_RELATIONSHIP_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_ARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_AUTO_SAVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_BULK_ARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_BULK_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_BULK_MOVE_LIST_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_BULK_UNARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_EVALUATION_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_EXPORT_CSV_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FAVORITE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FAVORITES_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FILE_VERSIONS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FORUM_MENTIONS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FORUM_MESSAGE_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FORUM_MESSAGE_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FORUM_MESSAGE_MENTION_READ_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_FORUM_MESSAGE_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GOOGLE_DRIVE_DOCUMENT_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GOOGLE_DRIVE_INSERT_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_AUTO_SAVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_EXPORT_CSV_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_LIST_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_PAGINATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_SHOW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_GROUP_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_HISTORY_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_IMPORT_CSV_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_IMPORT_CSV_STATUS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_IMPORT_CSV_TEMPLATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_MENTION_CANDIDATES_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_PAGINATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_PREVIEW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_PURGE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_REACTION_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_REORDER_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_SHOW_BY_SLUG_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_SHOW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_ROW_UNARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_ARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_BULK_ARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_BULK_UNARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_CREATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_DELETE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_EXPORT_CSV_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_IMPORT_ANALYZE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_IMPORT_COMMIT_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_IMPORT_ERRORS_CSV_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_IMPORT_PREVIEW_COLUMN_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_IMPORT_STATUS_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_IMPORT_UPLOAD_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_PAGINATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_PURGE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_SCHEMA_IMPORT_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_SHOW_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_UNARCHIVE_ERROR',
  ]),
  OpenApiResponse.errorSchema(500, [
    'SERVER_ERROR',
    'WORKSPACE_TABLE_UPDATE_ERROR',
  ]),
  OpenApiResponse.errorSchema(501, [
    'PG_UNSUPPORTED_OPERATOR',
    'PG_UNSUPPORTED_PATH',
  ]),
  OpenApiResponse.errorSchema(502, ['GOOGLE_DRIVE_UNAVAILABLE']),
  OpenApiResponse.errorSchema(502, ['LLM_REQUEST_FAILED']),
  OpenApiResponse.errorSchema(502, ['REPOSITORY_UNREACHABLE']),
  OpenApiResponse.errorSchema(502, [
    'TRANSCRIPTION_API_ERROR',
    'TRANSCRIPTION_API_INVALID_RESPONSE',
    'TRANSCRIPTION_API_UNREACHABLE',
    'TRANSCRIPTION_RESPONSE_TOO_LARGE',
  ]),
  OpenApiResponse.errorSchema(503, [
    'DATA_DRIVER_UNREACHABLE',
    'RATE_LIMITER_UNAVAILABLE',
  ]),
  OpenApiResponse.errorSchema(503, ['RATE_LIMITER_UNAVAILABLE']),
  OpenApiResponse.errorSchema(503, [
    'REPOSITORY_DISABLED',
    'REPOSITORY_NOT_CONFIGURED',
  ]),
  OpenApiResponse.errorSchema(503, ['REPOSITORY_NO_DEFAULT_WORKSPACE']),
]
