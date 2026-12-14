import type { PatternConfig } from './pattern/pattern-check.rules'

/**
 * This project's `pattern:check` configuration: the two lists the ruler
 * says to register here, and nothing beyond them.
 */
export const PATTERN_CONFIG: PatternConfig = {
  // `backend.md` §4.8: a query that sees the archived on purpose, with the
  // why in its code.
  softDeleteExempt: [
    // Not a query: it builds, in memory, the field record the row validator
    // reads from a metadata field; nothing is stored or filtered by trash.
    'app/services/user-metadata-validator/user-metadata-validator.service.ts',
  ],

  // `backend.md` §6: a key declared in the reader that no `Env.<KEY>` reads
  // because whoever reads it is the framework or the runtime. Empty: `PORT` and `NODE_ENV`
  // go through the reader, and the reader does not declare `HOST`/`TZ`.
  envOutsideReader: [],

  // `typescript.md` §2.1: the class that receives outside data and converts it
  // once. Only here `typeof`, `in`, `instanceof` and `Array.isArray` are allowed.
  typeBoundaries: [
    {
      file: 'app/repositories/shared/model-cast.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/model-entity.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/model-validation.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/model-update.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/object-id.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/postgres.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/postgres-row-collection.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/scoped-collection.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/ref-loader.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/row-links.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/row-assembly.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/row-store.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/row-store-mongo.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/row-stores.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/data-transaction.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/unit-of-work/unit-of-work.mongo.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/row/row.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/table/table.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/user/user.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/user-group/user-group.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/menu/menu.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/workspace-member/workspace-member.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/extensions/core/tools/installation-import/repositories/import-plan/import-plan.mongo.repository.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/models/field.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/models/relationship-link.ts',
      reason:
        'driver value (Mongo/Postgres): the raw document becomes an entity here',
    },
    {
      file: 'app/repositories/shared/postgres-sql-translator.ts',
      reason:
        'the Mongo filter and update grammar (`QueryFilter`, `UpdateOperators`) translated to SQL',
    },
    {
      file: 'app/repositories/row/row.memory.repository.ts',
      reason:
        'in-memory implementation of the contract: emulates the driver (filter, sort, raw document)',
    },
    {
      file: 'app/repositories/table/table.memory.repository.ts',
      reason:
        'in-memory implementation of the contract: emulates the driver (filter, sort, raw document)',
    },
    {
      file: 'app/repositories/user-group/user-group.memory.repository.ts',
      reason:
        'in-memory implementation of the contract: emulates the driver (filter, sort, raw document)',
    },
    {
      file: 'app/repositories/menu/menu.memory.repository.ts',
      reason:
        'in-memory implementation of the contract: emulates the driver (filter, sort, raw document)',
    },
    {
      file: 'app/core/openapi/zod-schema.ts',
      reason:
        'builds the OpenAPI document by reading the JSON Schema Zod emits and the model (schema nodes without a public type)',
    },
    {
      file: 'app/core/openapi/types.ts',
      reason:
        'builds the OpenAPI document by reading the JSON Schema Zod emits and the model (schema nodes without a public type)',
    },
    {
      file: 'app/core/openapi/model-schema.ts',
      reason:
        'builds the OpenAPI document by reading the JSON Schema Zod emits and the model (schema nodes without a public type)',
    },
    {
      file: 'app/core/openapi/response.ts',
      reason:
        'builds the OpenAPI document by reading the JSON Schema Zod emits and the model (schema nodes without a public type)',
    },
    {
      file: 'app/core/validator.ts',
      reason:
        'the validator: schema pieces over the raw body value (rowBody, listOrSibling, atLeastOneField)',
    },
    {
      file: 'app/core/write-refusal.ts',
      reason:
        'driver error (Mongo/Postgres refusal code) becomes a typed refusal',
    },
    {
      file: 'app/core/module-scan.ts',
      reason: 'dynamically imported module: its export is unknown',
    },
    {
      file: 'app/core/controllers.ts',
      reason: 'dynamically imported module: its export is unknown',
    },
    {
      file: 'app/core/di-registry.ts',
      reason: 'dynamically imported module: its export is unknown',
    },
    {
      file: 'app/services/extension/extension.service.ts',
      reason: 'dynamically imported module: its export is unknown',
    },
    {
      file: 'app/services/extension/extension.contract.ts',
      reason: 'dynamically imported module: its export is unknown',
    },
    {
      file: 'app/exceptions/handler.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/exceptions/http.exception.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/services/csv-export/csv-export.service.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/services/storage-migration-worker/storage-migration-worker.service.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/extensions/core/tools/bpm-modeler/processes/_shared.bpm-process-diagram.base.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/extensions/core/tools/generate-test-data/test-data/generate/generate.use-case.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/features/administrator/settings/test-connection/test-connection.use-case.ts',
      reason: 'caught error (`catch`) is unknown',
    },
    {
      file: 'app/hooks/security-event/security-event.service.ts',
      reason: 'Fastify hook: raw request body/params and response payload',
    },
    {
      file: 'app/hooks/presigned-url/presigned-url.service.ts',
      reason: 'Fastify hook: raw request body/params and response payload',
    },
    {
      file: 'app/hooks/logger/logger.service.ts',
      reason: 'Fastify hook: raw request body/params and response payload',
    },
    {
      file: 'app/hooks/error-log/error-log.service.ts',
      reason: 'Fastify hook: raw request body/params and response payload',
    },
    {
      file: 'app/hooks/secret-leak/secret-leak.service.ts',
      reason: 'Fastify hook: raw request body/params and response payload',
    },
    {
      file: 'app/hooks/workspace/workspace.service.ts',
      reason: 'Fastify hook: raw request body/params and response payload',
    },
    {
      file: 'app/core/request-headers.ts',
      reason:
        'request header as Node delivers it (`string | string[] | undefined`)',
    },
    {
      file: 'app/services/mcp-arguments/mcp-arguments.service.ts',
      reason: 'tool arguments of the MCP client (JSON without a type)',
    },
    {
      file: 'app/middleware/rate-limit.middleware.ts',
      reason: 'middleware before the validator: raw params, body and headers',
    },
    {
      file: 'app/middleware/workspace-target.middleware.ts',
      reason: 'middleware before the validator: raw params, body and headers',
    },
    {
      file: 'app/middleware/ai-access.middleware.ts',
      reason: 'middleware before the validator: raw params, body and headers',
    },
    {
      file: 'app/middleware/table-access.middleware.ts',
      reason: 'middleware before the validator: raw params, body and headers',
    },
    {
      file: 'app/middleware/setup-bootstrap.middleware.ts',
      reason: 'middleware before the validator: raw params, body and headers',
    },
    {
      file: 'app/services/script-execution/internal/vm-runner/vm-runner.service.ts',
      reason:
        'value handed over by the user script in the sandbox (isolated-vm)',
    },
    {
      file: 'app/services/script-execution/internal/sandbox-globals/sandbox-globals.service.ts',
      reason:
        'value handed over by the user script in the sandbox (isolated-vm)',
    },
    {
      file: 'app/services/spreadsheet-reader/spreadsheet-reader.service.ts',
      reason: 'spreadsheet cell as exceljs delivers it',
    },
    {
      file: 'app/services/mcp-transport/mcp-transport.service.ts',
      reason: 'JSON-RPC message of the MCP client',
    },
    {
      file: 'app/services/mcp-server/mcp-server.service.ts',
      reason: 'JSON-RPC message of the MCP client',
    },
    {
      file: 'app/services/socket-auth/socket-auth.service.ts',
      reason: 'socket handshake, token payload and message',
    },
    {
      file: 'app/services/chat-socket/chat-socket.service.ts',
      reason: 'socket handshake, token payload and message',
    },
    {
      file: 'app/services/job-room-namespace/job-room-namespace.service.ts',
      reason: 'socket handshake, token payload and message',
    },
    {
      file: 'app/services/queue-worker/queue-worker.service.ts',
      reason: 'job payload, failure and progress as BullMQ/Redis store them',
    },
    {
      file: 'app/services/storage-migration-queue/storage-migration-queue.service.ts',
      reason: 'job payload, failure and progress as BullMQ/Redis store them',
    },
    {
      file: 'app/services/csv-import-queue/csv-import-queue.service.ts',
      reason: 'job payload, failure and progress as BullMQ/Redis store them',
    },
    {
      file: 'app/services/rate-limit/rate-limit.service.ts',
      reason: 'job payload, failure and progress as BullMQ/Redis store them',
    },
    {
      file: 'app/extensions/core/tools/generate-test-data/generation-job-registry.service.ts',
      reason: 'job payload, failure and progress as BullMQ/Redis store them',
    },
    {
      file: 'app/services/i18n/i18n.service.ts',
      reason: 'message catalog read from JSON and the message argument',
    },
    {
      file: 'app/services/i18n/i18n.fake.ts',
      reason: 'message catalog read from JSON and the message argument',
    },
    {
      file: 'app/services/storage/internal/s3-storage/s3-storage.service.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/services/llm-chat/internal/llm-http/llm-http.service.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/services/llm-chat/internal/claude-provider/claude-provider.service.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/services/llm-chat/internal/openai-compat-provider/openai-compat-provider.service.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/services/llm-completion/llm-completion.service.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/services/http-outbound/http-outbound.service.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/extensions/core/tools/doc-transcription/documents/transcribe/transcribe.use-case.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/extensions/core/tools/doc-transcription/documents/transcribe/transcribe.controller.ts',
      reason: 'external API response or SDK error (S3, LLM, HTTP)',
    },
    {
      file: 'app/services/storage/storage.service.ts',
      reason: 'stream chunk (Buffer or text) and multipart error',
    },
    {
      file: 'app/services/archive-reader/archive-reader.service.ts',
      reason: 'stream chunk (Buffer or text) and multipart error',
    },
    {
      file: 'app/services/multipart/multipart.service.ts',
      reason: 'stream chunk (Buffer or text) and multipart error',
    },
    {
      file: 'app/services/session/session.service.ts',
      reason: 'session cookie (JSON) and stored secret (sealed or legacy)',
    },
    {
      file: 'app/services/secret-crypto/secret-crypto.service.ts',
      reason: 'session cookie (JSON) and stored secret (sealed or legacy)',
    },
    {
      file: 'app/services/logger/logger.service.ts',
      reason: 'free log argument',
    },
    {
      file: 'app/services/date/date.service.ts',
      reason: 'date reader for outside values: spreadsheet and script API',
    },
    {
      file: 'app/services/type-guard/type-guard.service.ts',
      reason: 'the named JSON object guard',
    },
    {
      file: 'app/services/row-payload-validator/row-payload-validator.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation/field-validation-rule.base.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation/string-format-rule.base.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation-rule-registry/internal/are-unique-values-rule/are-unique-values-rule.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation-rule-registry/internal/is-not-rule/is-not-rule.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation-rule-registry/internal/is-in-range-rule/is-in-range-rule.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation-rule-registry/internal/email-exists-rule/email-exists-rule.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation-rule-registry/internal/not-empty-rule/not-empty-rule.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/services/field-validation-rule-registry/internal/is-unique-rule/is-unique-rule.service.ts',
      reason:
        'the dynamic validator of the row payload: the field value is checked against the field type',
    },
    {
      file: 'app/extensions/core/tools/installation-import/introspection.service.ts',
      reason: 'document of the legacy installation (source Mongo)',
    },
    {
      file: 'app/extensions/core/tools/installation-import/value-transform.service.ts',
      reason: 'document of the legacy installation (source Mongo)',
    },
    {
      file: 'app/extensions/core/tools/installation-import/_shared.source.ts',
      reason: 'document of the legacy installation (source Mongo)',
    },
    {
      file: 'app/extensions/core/tools/installation-import/source-reader.service.ts',
      reason: 'document of the legacy installation (source Mongo)',
    },
    {
      file: 'app/extensions/core/tools/installation-import/version-detect.service.ts',
      reason: 'document of the legacy installation (source Mongo)',
    },
    {
      file: 'app/extensions/core/tools/installation-import/test/seed-legacy-source.ts',
      reason: 'document of the legacy installation (source Mongo)',
    },
    {
      file: 'app/extensions/core/modules/repository/apps/list/list.use-case.ts',
      reason: 'package of the remote catalog (HTTP)',
    },
    {
      file: 'app/extensions/core/modules/repository/apps/install/install.use-case.ts',
      reason: 'package of the remote catalog (HTTP)',
    },
    {
      file: 'app/extensions/core/modules/repository/repository-package.service.ts',
      reason: 'package of the remote catalog (HTTP)',
    },
    {
      file: 'app/extensions/core/tools/tables-import-export/import-package-reader.service.ts',
      reason: 'imported package (zip with the tables JSON)',
    },
    {
      file: 'app/extensions/core/tools/clone-table/templates/kanban-template.ts',
      reason:
        'source text of the user script (JS run in the sandbox), not TypeScript',
    },
    {
      file: 'app/extensions/core/tools/clone-table/templates/calendar-template.ts',
      reason:
        'source text of the user script (JS run in the sandbox), not TypeScript',
    },
    {
      file: 'app/extensions/core/tools/clone-table/templates/forum-template.ts',
      reason:
        'source text of the user script (JS run in the sandbox), not TypeScript',
    },
    {
      file: 'app/extensions/core/plugins/row-access/settings-schema.ts',
      reason: 'stored extension settings (JSON) read into the typed settings',
    },
    {
      file: 'app/extensions/core/tools/bpm-modeler/processes/apply/apply.use-case.ts',
      reason: 'form schema JSON of the BPM process (bpmn-js properties)',
    },
  ],

  // `architecture.md` §6: a rule the code does not meet yet → the task that
  // zeroes it. The counts, in `scripts/pattern-check.baseline.json`, only shrink:
  // a new occurrence fails, and the rule leaves here when the count reaches zero.
  baseline: {
    'unlisted-suffix':
      '`.types`, `.model`, `.constants` e `.import` das extensoes saem quando a extensao virar fatia vertical (`architecture.md` §3.1; sem tarefa ainda)',
    'model-outside-repository':
      'store sobre collection vira repository na 6.4 (`#models/` so em `repositories/`)',
    'trash-filter':
      'filtro de lixeira so no repository na 6.4 (`trash.service`, use-cases e extensoes que montam a consulta)',
    'shared-with-io':
      'o enum de recusa que o `_shared` le de `services/` vira fato de dominio em `domain/<entidade>/<entidade>.errors.ts` na 6.15',
  },

  // `architecture.md` §3: what stays at the backend root outside the tree.
  rootExceptions: [
    {
      entry: '_types',
      reason:
        'declaracoes de modulo (`declare module` do fastify e de pacotes sem tipo), lidas por `typeRoots` do tsconfig',
    },
    {
      entry: '_storage',
      reason:
        'raiz do driver de storage local em runtime; versiona so os dois logos padrao que a imagem copia',
    },
    {
      entry: '.env.test.import.example',
      reason:
        'modelo do `.env.test.import` da suite `pnpm test:import` (Mongo de origem da importacao)',
    },
    {
      entry: 'vitest.shared.ts',
      reason: 'o que as duas configs do Vitest (unit e e2e) dividem',
    },
    {
      entry: 'infra',
      reason: 'imagem do MinIO de teste usada pelo `docker-compose.yml`',
    },
    {
      entry: '.prettierignore',
      reason: 'o que o Prettier nao formata (artefato gerado, build)',
    },
    {
      entry: '.dependency-cruiser-known-violations.json',
      reason:
        'baseline do `depcruise --ignore-known`: violacoes que a migracao estrutural (6.4, 6.15-6.21) ainda zera',
    },
  ],
}
