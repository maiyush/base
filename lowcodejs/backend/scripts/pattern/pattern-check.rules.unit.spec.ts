import { describe, expect, it } from 'vitest'

import {
  run,
  useCase,
  USE_CASE,
  BASE,
  ENV,
  CONFIG,
} from '#scripts/pattern/pattern-check.fixtures'
import { PatternCheck } from '#scripts/pattern/pattern-check.rules'

/**
 * The import, use-case and ENV rules of `pattern:check`
 * (`scripts/pattern/pattern-check.rules.ts`), over the in-memory tree of
 * `pattern-check.fixtures.ts`.
 */
describe('pattern-check', () => {
  it('zod only in the configured z of shared/src/validator.ts, @vinejs/vine nowhere (architecture.md §3)', () => {
    expect(
      run([
        {
          path: 'app/services/slug/slug.service.ts',
          content: "\nimport { z } from 'zod';\n",
        },
        {
          path: 'app/core/validator.ts',
          content: "import type { Infer } from '@vinejs/vine/types';\n",
        },
        {
          path: '../frontend/src/lib/validator.ts',
          content: "import { z } from 'zod/v4';\n",
        },
        {
          path: '../frontend/src/components/form.tsx',
          content: "import { z } from '@lowcodejs/shared';\n",
        },
      ]).filter((finding) =>
        ['zod-outside-validator', 'vine-banned'].includes(finding.rule),
      ),
    ).toEqual([
      {
        file: 'app/services/slug/slug.service.ts',
        rule: 'zod-outside-validator',
        line: 2,
      },
      {
        file: 'app/core/validator.ts',
        rule: 'vine-banned',
        line: 1,
      },
      {
        file: '../frontend/src/lib/validator.ts',
        rule: 'zod-outside-validator',
        line: 1,
      },
    ])
  })

  it('shared/ depends on zod, and on @tiptap/* only in the rich-text list (decision #59)', () => {
    expect(
      run([
        {
          path: '../shared/src/rich-text-schema.ts',
          content:
            "import StarterKit from '@tiptap/starter-kit';\nimport { common } from 'lowlight';\nimport { RichText } from './records/rich-text.js';\n",
        },
        {
          path: '../shared/src/records/row.ts',
          content:
            "import { z } from 'zod';\nimport { getSchema } from '@tiptap/core';\nimport { DateTime } from 'luxon';\n",
        },
        {
          path: '../shared/src/rich-text-schema.test.ts',
          content: "import { describe } from 'vitest';\n",
        },
      ]).filter((finding) => finding.rule === 'shared-package'),
    ).toEqual([
      {
        file: '../shared/src/records/row.ts',
        rule: 'shared-package',
        line: 2,
      },
      {
        file: '../shared/src/records/row.ts',
        rule: 'shared-package',
        line: 3,
      },
    ])
  })

  it('the arrow between layers points inward', () => {
    const findings = run([
      {
        path: 'app/core/either.ts',
        content: "import x from '#services/slug/slug.service';\n",
      },
      {
        path: 'app/services/slug/slug.service.ts',
        content:
          "import x from '#features/administrator/users/archive/archive.use-case';\n",
      },
      {
        path: 'app/models/user.ts',
        content: "import x from '#features/_shared.row-edit';\n",
      },
      {
        path: 'app/features/account/profile/show/show.use-case.ts',
        content:
          "import x from '#features/administrator/users/archive/archive.use-case';\nimport y from '../../../_shared.row-edit';\nimport z from '#features/account/_shared.profile';\n",
      },
    ])
    expect(findings).toContainEqual({
      file: 'app/core/either.ts',
      rule: 'core-imports-above',
      line: 1,
    })
    expect(findings).toContainEqual({
      file: 'app/services/slug/slug.service.ts',
      rule: 'service-imports-feature',
      line: 1,
    })
    expect(
      run([
        {
          path: 'app/services/slug/slug.service.ts',
          content: "import x from '#features/_shared.row-edit';\n",
        },
      ]),
    ).toContainEqual({
      file: 'app/services/slug/slug.service.ts',
      rule: 'service-imports-feature',
      line: 1,
    })
    expect(findings).toContainEqual({
      file: 'app/features/account/profile/show/show.use-case.ts',
      rule: 'feature-imports-feature',
      line: 1,
    })
    expect(
      findings.filter(
        (finding) =>
          finding.file ===
            'app/features/account/profile/show/show.use-case.ts' &&
          finding.rule === 'feature-imports-feature',
      ),
    ).toHaveLength(1)
  })

  it('feature imports the service contract, not its implementation', () => {
    const findings = run([
      {
        path: 'app/features/administrator/users/archive/archive.controller.ts',
        content:
          "import StorageService from '#services/storage/storage.service';\n" +
          "import { StorageContract } from '#services/storage/storage.contract';\n" +
          "import SlugService from '#services/slug/slug.service';\n",
      },
      {
        path: 'app/features/administrator/users/archive/archive.e2e.spec.ts',
        content:
          "import StorageService from '#services/storage/storage.service';\n",
      },
      {
        path: 'app/extensions/core/tools/x/boot.ts',
        content:
          "import StorageService from '#services/storage/storage.service';\n",
      },
    ])
    expect(
      findings.filter(
        (finding) => finding.rule === 'feature-imports-implementation',
      ),
    ).toEqual([
      {
        file: 'app/features/administrator/users/archive/archive.controller.ts',
        rule: 'feature-imports-implementation',
        line: 1,
      },
    ])
  })

  it('use-case: throw, *OrFail(), log tag and session scope under another name', () => {
    const findings = run([
      useCase(
        [
          'type Payload = { userId: string; id: string };',
          '  execute() {',
          "    // throw new Error('comentario nao conta')",
          "    throw new Error('x');",
          '    User.findOrFail(1);',
          "    console.error('[users > archive][error]');",
          '  }',
        ].join('\n'),
      ),
    ])
    const rules = findings.map((finding) => finding.rule)
    expect(rules).toEqual([
      'throw-in-use-case',
      'or-fail-in-use-case',
      'log-tag',
      'session-scope',
    ])
  })

  it('Payload without a semicolon: the end of the type is the line, not the file', () => {
    const findings = run([
      useCase(
        [
          'type Payload = Merge<',
          '  { actor: Actor },',
          '  { id: string }',
          '>',
          'type Other =',
          '  | { a: string }',
          '  | { b: string }',
          '  private join(userId: string, ownerId: string) {}',
        ].join('\n'),
      ),
    ])
    expect(findings.map((finding) => finding.rule)).not.toContain(
      'session-scope',
    )
    expect(
      run([
        useCase('type Payload =\n  | { userId: string }\n  | { id: string }'),
      ]).map((finding) => finding.rule),
    ).toContain('session-scope')
  })

  it('policy in the controller', () => {
    expect(
      run([
        {
          path: 'app/features/administrator/users/archive/archive.controller.ts',
          content:
            'export default class AdministratorUserArchiveController {\n  constructor(private readonly policy: UserPolicy) {}\n}\n',
        },
      ]),
    ).toEqual([
      {
        file: 'app/features/administrator/users/archive/archive.controller.ts',
        rule: 'policy-outside-use-case',
        line: 2,
      },
    ])
  })

  it('deletedAt filter outside the model, and not the response field', () => {
    const findings = run([
      {
        path: 'app/services/slug/slug.service.ts',
        content: 'find({ deletedAt: null });\n',
      },
      {
        path: 'app/services/storage/storage.service.ts',
        content: 'send({ deletedAt: new Date() });\n',
      },
      { path: 'app/models/user.ts', content: 'find({ deletedAt: null });\n' },
    ])
    expect(findings).toEqual([
      {
        file: 'app/services/slug/slug.service.ts',
        rule: 'trash-filter',
        line: 1,
      },
    ])
    expect(
      new PatternCheck(
        [
          ...BASE,
          {
            path: 'app/services/slug/slug.service.ts',
            content: 'find({ deletedAt: null });\n',
          },
        ],
        { ...CONFIG, softDeleteExempt: ['app/services/slug/slug.service.ts'] },
      ).run(),
    ).toEqual([])
  })

  it('ENV: dead key and process.env outside the reader', () => {
    const findings = run([
      {
        path: 'start/env.ts',
        content: ENV.replace(
          '  });',
          '    REDIS_URL: EnvReader.required(),\n  });',
        ),
      },
      {
        path: 'config/queue.ts',
        content: 'const host = process.env.REDIS_URL;\n',
      },
    ])
    expect(findings).toEqual([
      { file: 'start/env.ts', rule: 'dead-env', line: 5 },
      {
        file: 'config/queue.ts',
        rule: 'process-env-outside-reader',
        line: 1,
      },
    ])
  })

  it('minio only in the local compose and in infra/minio (tooling.md §8.4)', () => {
    expect(
      run([
        { path: 'docker-compose.yml', content: 'services:\n  minio:\n' },
        { path: 'infra/minio/Dockerfile', content: 'ENTRYPOINT ["minio"]\n' },
        {
          path: 'Dockerfile-production',
          content: 'FROM node\nRUN minio server\n',
        },
        { path: '../.github/workflows/deploy.yml', content: 'image: MinIO\n' },
        {
          path: '../.github/workflows/main-check-backend.yml',
          content: 'name: MinIO de teste\n',
        },
        {
          path: '../.github/workflows/main-deploy-coolify.yml',
          content: 'image: minio\n',
        },
        { path: 'app/core/dominio.ts', content: '// dominio, nao o storage\n' },
        { path: 'tests/upload-fixtures.ts', content: '// MinIO\n' },
        { path: 'app/repositories/model.spec.ts', content: '// MinIO\n' },
      ]),
    ).toEqual([
      {
        file: 'Dockerfile-production',
        rule: 'minio-outside-test',
        line: 2,
      },
      {
        file: '../.github/workflows/deploy.yml',
        rule: 'minio-outside-test',
        line: 1,
      },
      {
        file: '../.github/workflows/main-deploy-coolify.yml',
        rule: 'minio-outside-test',
        line: 1,
      },
    ])
  })

  it('relation by $in, never $lookup (backend-fastify.md §4)', () => {
    expect(
      run([
        {
          path: 'app/repositories/shared/scoped-collection.ts',
          content: "const JOIN = ['$lookup']\n",
        },
        {
          path: 'app/services/user/user.service.ts',
          content: "const a = 1\nconst stage = { $lookup: { from: 'x' } }\n",
        },
        {
          path: 'app/repositories/shared/owner-order.ts',
          content: '// not a $lookup on purpose\n',
        },
      ]),
    ).toEqual([
      {
        file: 'app/services/user/user.service.ts',
        rule: 'relation-by-in',
        line: 2,
      },
    ])
  })

  it('an unused config exception fails (architecture.md §6)', () => {
    const findings = new PatternCheck(
      [
        ...BASE,
        {
          path: 'app/services/slug/slug.service.ts',
          content: 'find({ deletedAt: null });\n',
        },
      ],
      {
        ...CONFIG,
        softDeleteExempt: [
          'app/services/slug/slug.service.ts',
          'app/services/storage/storage.service.ts',
        ],
        envOutsideReader: ['PORT', 'HOST'],
        rootExceptions: [
          { entry: '_types', reason: 'module declarations' },
          { entry: 'gone', reason: 'removed' },
        ],
      },
      ['app', '_types'],
    )
      .run()
      .map(({ file, rule }) => ({ file, rule }))
    expect(findings).toEqual([
      {
        file: 'app/services/storage/storage.service.ts',
        rule: 'unused-exception',
      },
      { file: 'HOST', rule: 'unused-exception' },
      { file: 'gone', rule: 'unused-exception' },
    ])
  })

  it('without the root list, the root exception is not enforced', () => {
    expect(run()).toEqual([])
  })

  it('per-layer suffix whitelist (architecture.md §3)', () => {
    const findings = run([
      { path: 'app/core/row.types.ts', content: '' },
      { path: 'app/core/openapi/schema.generated.ts', content: '' },
      { path: 'app/models/user.model.ts', content: '' },
      {
        path: 'app/extensions/core/plugins/kanban/kanban.helper.ts',
        content: '',
      },
      { path: 'app/extensions/core/plugins/kanban/boot.ts', content: '' },
      {
        path: 'app/extensions/core/plugins/kanban/cards/show/show.controller.ts',
        content: '',
      },
      { path: 'app/services/mail/mail.contract.ts', content: '' },
      { path: 'app/services/mail/mail.service.ts', content: '' },
      { path: 'app/hooks/boot/boot.base.ts', content: '' },
      { path: 'app/utils/date.ts', content: '' },
    ])
    expect(findings).toEqual([
      {
        file: 'app/core/row.types.ts',
        rule: 'unlisted-suffix',
        line: 1,
      },
      {
        file: 'app/models/user.model.ts',
        rule: 'unlisted-suffix',
        line: 1,
      },
      {
        file: 'app/extensions/core/plugins/kanban/kanban.helper.ts',
        rule: 'unlisted-suffix',
        line: 1,
      },
      {
        file: 'app/hooks/boot/boot.base.ts',
        rule: 'unlisted-suffix',
        line: 1,
      },
      { file: 'app/utils/date.ts', rule: 'unlisted-suffix', line: 1 },
    ])
  })

  it('repositories/shared/<nome>.ts holds the mechanics of 2+ repositories; a loose root file does not (architecture.md §3, régua #256)', () => {
    const findings = run([
      { path: 'app/repositories/shared/scoped-collection.ts', content: '' },
      {
        path: 'app/repositories/shared/scoped-collection.unit.spec.ts',
        content: '',
      },
      { path: 'app/repositories/scoped-collection.base.ts', content: '' },
    ])
    expect(findings).toEqual([
      {
        file: 'app/repositories/scoped-collection.base.ts',
        rule: 'role-suffix',
        line: 1,
      },
    ])
  })

  it('models only in repositories; domain only core and shared (architecture.md §6)', () => {
    const findings = run([
      {
        path: 'app/core/listing.ts',
        content: "import { USER } from '#models/user';\n",
      },
      {
        path: 'app/repositories/user/user.mongo.repository.ts',
        content: "import { USER } from '#models/user';\n",
      },
      {
        path: 'app/repositories/user/user.repository.ts',
        content: '',
      },
      {
        path: 'app/repositories/user/user.memory.repository.ts',
        content: '',
      },
      {
        path: 'database/seeders/user.seed.ts',
        content: "import { USER } from '#models/user';\n",
      },
      {
        path: 'app/features/administrator/users/archive/archive.e2e.spec.ts',
        content: "import { USER } from '#models/user';\n",
      },
      {
        path: 'app/domain/menu/menu.entity.ts',
        content: [
          "import { left } from '@lowcodejs/shared';",
          "import { ObjectId } from 'mongodb';",
          "import { Env } from '#start/env';",
          "import { MenuArchived } from './menu.errors';",
        ].join('\n'),
      },
      { path: 'app/domain/menu/menu.errors.ts', content: '' },
      {
        path: 'app/domain/menu/menu.unit.spec.ts',
        content: "import { it } from 'vitest';\n",
      },
    ])
    expect(findings).toEqual([
      {
        file: 'app/core/listing.ts',
        rule: 'model-outside-repository',
        line: 1,
      },
      {
        file: 'database/seeders/user.seed.ts',
        rule: 'model-outside-repository',
        line: 1,
      },
      {
        file: 'app/domain/menu/menu.entity.ts',
        rule: 'domain-imports-outside',
        line: 2,
      },
      {
        file: 'app/domain/menu/menu.entity.ts',
        rule: 'domain-imports-outside',
        line: 3,
      },
    ])
  })

  it('an extension repeats repositories/ and models/ rooted at itself (architecture.md §3.1)', () => {
    const root = 'app/extensions/forms/plugins/demo'
    const model = `import { DEMO } from '#extensions/forms/plugins/demo/models/demo';\n`
    const findings = run([
      { path: `${root}/models/demo.ts`, content: '' },
      {
        path: `${root}/repositories/demo/demo.repository.ts`,
        content: '',
      },
      {
        path: `${root}/repositories/demo/demo.mongo.repository.ts`,
        // The repository of an extension joins core models too.
        content: `${model}import { USER } from '#models/user';\n`,
      },
      {
        path: `${root}/repositories/demo/demo.memory.repository.ts`,
        // The trash filter lives in the repository, the extension's too.
        content: 'const live = { trashed: false }\n',
      },
      { path: `${root}/openapi.ts`, content: model },
      { path: `${root}/config/show/show.use-case.ts`, content: model },
      { path: `${root}/demo.model.ts`, content: '' },
    ])

    expect(findings).toEqual([
      {
        file: `${root}/demo.model.ts`,
        rule: 'unlisted-suffix',
        line: 1,
      },
      {
        file: `${root}/config/show/show.use-case.ts`,
        rule: 'model-outside-repository',
        line: 1,
      },
    ])
  })

  it('the domain spec uses the test factory; the entity does not', () => {
    const findings = run([
      { path: 'database/factories/menu.factory.ts', content: '' },
      { path: 'app/domain/menu/menu.errors.ts', content: '' },
      {
        path: 'app/domain/menu/menu.unit.spec.ts',
        content:
          "import { makeMenu } from '#database/factories/menu.factory';\n",
      },
      {
        path: 'app/domain/menu/menu.entity.ts',
        content:
          "import { makeMenu } from '#database/factories/menu.factory';\n",
      },
    ])
    expect(findings).toEqual([
      {
        file: 'app/domain/menu/menu.entity.ts',
        rule: 'domain-imports-outside',
        line: 1,
      },
    ])
  })

  it('a feature imports the .contract.ts contract, not the implementation', () => {
    const findings = run([
      { path: 'app/services/mail/mail.contract.ts', content: '' },
      { path: 'app/services/mail/mail.service.ts', content: '' },
      {
        path: 'app/features/administrator/users/archive/archive.use-case.ts',
        content: `import { MailService } from '#services/mail/mail.service';\n${BASE.find((file) => file.path === USE_CASE)?.content ?? ''}`,
      },
    ]).filter((finding) => finding.rule === 'feature-imports-implementation')
    expect(findings).toEqual([
      {
        file: USE_CASE,
        rule: 'feature-imports-implementation',
        line: 1,
      },
    ])
  })

  it('health-check: a literal route in both apps and no other probe (architecture.md §7)', () => {
    const frontend = {
      path: '../frontend/src/routes/health-check.ts',
      content: "createFileRoute('/health-check')",
    }
    expect(run([frontend])).toEqual([])

    const findings = run(
      [
        {
          path: 'app/features/health-check.controller.ts',
          content: "@GET({ url: '/health' })\n",
        },
        { path: '../frontend/src/routes/index.tsx', content: '' },
        {
          path: 'Dockerfile-production',
          content:
            'HEALTHCHECK --interval=30s \\\n  CMD curl -fsS http://127.0.0.1:3000/healthz || exit 1\n',
        },
        {
          path: 'docker-compose.yml',
          content: [
            'services:',
            '  app:',
            '    healthcheck:',
            "      test: ['CMD', 'wget', '-q', 'http://127.0.0.1:3000/']",
            '  minio:',
            '    healthcheck:',
            "      test: ['CMD', 'wget', 'http://127.0.0.1:9000/minio/health/live']",
          ].join('\n'),
        },
      ],
      [],
    ).filter((finding) => finding.rule.startsWith('health-check'))
    expect(findings).toEqual([
      {
        file: 'app/features/health-check.controller.ts',
        rule: 'health-check-route',
        line: 1,
      },
      {
        file: '../frontend/src/routes/health-check.ts',
        rule: 'health-check-route',
        line: 1,
      },
      {
        file: 'app/features/health-check.controller.ts',
        rule: 'health-check-probe',
        line: 1,
      },
      {
        file: 'Dockerfile-production',
        rule: 'health-check-probe',
        line: 2,
      },
      {
        file: 'docker-compose.yml',
        rule: 'health-check-probe',
        line: 4,
      },
    ])
  })

  it('use-case: log tag and 500 code derive from the path, with the module (backend.md §3)', () => {
    const findings = run([
      useCase(
        [
          '  async execute() {',
          '    try {',
          '    } catch (error) {',
          '      logger.error(',
          '        { err: error },',
          "        '[users > archive][error]',",
          '      )',
          "      logger.error({ err: error }, '[administrator/users > archive][abort][error]')",
          '      return left(',
          '        HTTPException.InternalServerError(',
          "          t('errors.internal'),",
          "          'SERVER_ERROR',",
          '        ),',
          '      )',
          '    }',
          "    return left(HTTPException.InternalServerError(t('x'), 'ADMINISTRATOR_USER_ARCHIVE_ERROR'))",
          '  }',
        ].join('\n'),
      ),
    ]).filter((finding) => ['log-tag', 'code-500'].includes(finding.rule))
    expect(findings).toEqual([
      { file: USE_CASE, rule: 'log-tag', line: 8 },
      { file: USE_CASE, rule: 'code-500', line: 14 },
    ])
  })

  it('use-case: the session scope is called actor; actorUserId fails (backend.md §4.3)', () => {
    expect(
      run([useCase('type Payload = { actorUserId: string; id: string };')]),
    ).toEqual([{ file: USE_CASE, rule: 'session-scope', line: 3 }])
    expect(
      run([useCase('type Payload = { actor: Actor; id: string };')]),
    ).toEqual([])
    expect(
      run([
        {
          path: 'app/features/administrator/users/users.validator.ts',
          content:
            "import { type ActorScope } from '#core/validator';\n// actorUserId em comentario nao conta\n",
        },
        {
          path: 'app/features/administrator/users/archive/archive.e2e.spec.ts',
          content: 'actorUserId: id',
        },
        {
          path: 'app/features/administrator/users/archive/archive.controller.ts',
          content:
            'await this.useCase.execute({\n  actorUserId: request.user.sub,\n})\n',
        },
        {
          // The key the row service reads is not the session scope.
          path: 'app/features/administrator/users/archive/archive.use-case.ts',
          content:
            'type Payload = { actor: Actor }\nawait this.rows.list({ actorUserId: payload.actor.id })\n',
        },
      ]).filter((finding) => finding.rule === 'session-scope'),
    ).toEqual([
      {
        file: 'app/features/administrator/users/users.validator.ts',
        rule: 'session-scope',
        line: 1,
      },
      {
        file: 'app/features/administrator/users/archive/archive.controller.ts',
        rule: 'session-scope',
        line: 2,
      },
    ])
  })

  it('trash filter (trashed or deletedAt) only in the model, the repository and the domain (backend.md §4.8)', () => {
    const findings = run([
      {
        path: 'app/services/table/table.service.ts',
        content: 'find({ trashed: false });\n',
      },
      {
        path: 'app/repositories/user/user.mongo.repository.ts',
        content: 'find({ trashed: false });\n',
      },
      {
        path: 'app/repositories/user/user.memory.repository.ts',
        content: 'rows.filter((row) => !row.trashed);\n',
      },
      {
        path: 'app/domain/user/user.entity.ts',
        content: 'return { trashed: false, trashedAt: null };\n',
      },
      {
        path: 'app/core/presenter.ts',
        content: 'send({ trashed: row.trashed });\n',
      },
      {
        path: 'app/core/listing.ts',
        content: "\nfind({ 'trashed': { $ne: true } });\n",
      },
    ]).filter((finding) => finding.rule === 'trash-filter')
    expect(findings).toEqual([
      {
        file: 'app/services/table/table.service.ts',
        rule: 'trash-filter',
        line: 1,
      },
      { file: 'app/core/listing.ts', rule: 'trash-filter', line: 2 },
    ])
  })

  it('_shared is only a pure function: no model, repository, service, database, disk or network (backend.md §4.9)', () => {
    const findings = run([
      {
        path: 'app/features/administrator/_shared.user-lookup.ts',
        content: [
          "import { USER } from '#models/user';",
          "import { UserRepository } from '#repositories/user/user.repository';",
          "import { readFile } from 'node:fs/promises';",
          "import { slugify } from '#core/slug';",
          "import type { MailContract } from '#services/mail/mail.contract';",
        ].join('\n'),
      },
      {
        path: 'app/features/_shared.row-edit.base.ts',
        content:
          "import { RowRepository } from '#repositories/row/row.repository';\n",
      },
      {
        path: 'app/features/administrator/users/_shared.user-refusal.ts',
        content:
          "import { HTTPException } from '#exceptions/http.exception';\nawait fetch(url);\n",
      },
    ]).filter((finding) => finding.rule === 'shared-with-io')
    expect(findings).toEqual([
      {
        file: 'app/features/administrator/_shared.user-lookup.ts',
        rule: 'shared-with-io',
        line: 1,
      },
      {
        file: 'app/features/administrator/_shared.user-lookup.ts',
        rule: 'shared-with-io',
        line: 2,
      },
      {
        file: 'app/features/administrator/_shared.user-lookup.ts',
        rule: 'shared-with-io',
        line: 3,
      },
      {
        file: 'app/features/administrator/users/_shared.user-refusal.ts',
        rule: 'shared-with-io',
        line: 2,
      },
    ])
  })

  it('a controller does not spread a raw body into the payload (backend.md §4.1)', () => {
    const findings = run([
      {
        path: 'app/features/administrator/users/archive/archive.controller.ts',
        content: [
          'export default class AdministratorUserArchiveController {',
          '  handle(request) {',
          '    const body = Validator.validate(request.body)',
          '    return this.useCase.execute({ ...request.body, ...(request.query as X), ...body })',
          '  }',
          '}',
        ].join('\n'),
      },
      {
        path: 'app/extensions/core/plugins/kanban/cards/show/show.controller.ts',
        content: 'execute({ ...request.params, actor })\n',
      },
    ]).filter((finding) => finding.rule === 'raw-body-spread')
    expect(findings).toEqual([
      {
        file: 'app/features/administrator/users/archive/archive.controller.ts',
        rule: 'raw-body-spread',
        line: 4,
      },
      {
        file: 'app/features/administrator/users/archive/archive.controller.ts',
        rule: 'raw-body-spread',
        line: 4,
      },
      {
        file: 'app/extensions/core/plugins/kanban/cards/show/show.controller.ts',
        rule: 'raw-body-spread',
        line: 1,
      },
    ])
  })

  it('a type check outside the validator is a finding, one per occurrence', () => {
    const findings = run([
      {
        path: 'app/services/menu/menu.service.ts',
        content: [
          '// typeof x === "string" no comentario nao conta',
          "if (typeof value === 'string' || Array.isArray(value)) return",
          "if ('_id' in item && item instanceof Date) return",
          'type K = ValueOf<typeof MENU>',
        ].join('\n'),
      },
      {
        path: 'app/features/administrator/menus/menus.validator.ts',
        content: "if (typeof value === 'string') return\n",
      },
    ]).filter((finding) => finding.rule === 'runtime-type-check')
    expect(findings).toEqual([
      {
        file: 'app/services/menu/menu.service.ts',
        rule: 'runtime-type-check',
        line: 2,
      },
      {
        file: 'app/services/menu/menu.service.ts',
        rule: 'runtime-type-check',
        line: 2,
      },
      {
        file: 'app/services/menu/menu.service.ts',
        rule: 'runtime-type-check',
        line: 3,
      },
      {
        file: 'app/services/menu/menu.service.ts',
        rule: 'runtime-type-check',
        line: 3,
      },
    ])
  })

  it('a listed boundary checks types; one that left the tree is a finding', () => {
    const inBoundary = run([
      {
        path: 'app/core/openapi/zod-schema.ts',
        content: "if (typeof node === 'object') return\n",
      },
    ]).filter((finding) => finding.rule.includes('type'))
    expect(inBoundary).toEqual([])

    const gone = run([], ['app/core/openapi/zod-schema.ts']).filter(
      (finding) => finding.rule === 'stale-type-boundary',
    )
    expect(gone).toEqual([
      {
        file: 'app/core/openapi/zod-schema.ts',
        rule: 'stale-type-boundary',
        line: 1,
      },
    ])
  })

  it('tests/ holds only infrastructure', () => {
    expect(run([{ path: 'tests/alias.unit.spec.ts', content: '' }])).toEqual([
      {
        file: 'tests/alias.unit.spec.ts',
        rule: 'misplaced-spec',
        line: 1,
      },
    ])
  })
})
