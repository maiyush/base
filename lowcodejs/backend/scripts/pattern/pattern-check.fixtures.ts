import {
  type PatternConfig,
  PatternCheck,
  type SourceFile,
} from '#scripts/pattern/pattern-check.rules'

/**
 * The in-memory tree of the `pattern:check` specs: the base meets the whole
 * ruler, and `run` applies each case's swaps and returns the findings.
 */

export const CONFIG: PatternConfig = {
  softDeleteExempt: [],
  envOutsideReader: ['PORT'],
  rootExceptions: [{ entry: '_types', reason: 'module declarations' }],
  typeBoundaries: [
    { file: 'app/core/openapi/zod-schema.ts', reason: 'json schema nodes' },
  ],
  baseline: {},
}

export const ENV = `export const EnvSchema = z
  .object({
    DATABASE_URL: EnvReader.required(),
    PORT: EnvReader.integer(3000),
  });
`

export const BASE: ReadonlyArray<SourceFile> = [
  {
    path: '../shared/src/validator.ts',
    content: "import { z } from 'zod';\n",
  },
  { path: '../shared/src/either.ts', content: '' },
  {
    path: 'app/core/validator.ts',
    content: "export { z } from '@lowcodejs/shared';\n",
  },
  { path: 'app/core/validator.unit.spec.ts', content: '' },
  { path: 'app/core/response.ts', content: '' },
  { path: 'app/core/openapi/zod-schema.ts', content: '' },
  { path: 'app/domain/user/user.entity.ts', content: '' },
  { path: 'app/repositories/user/user.repository.ts', content: '' },
  { path: 'app/exceptions/http.exception.ts', content: '' },
  { path: 'app/exceptions/handler.ts', content: '' },
  { path: 'app/models/user.ts', content: '' },
  { path: 'app/policies/user.policy.ts', content: '' },
  { path: 'app/middleware/auth.middleware.ts', content: '' },
  { path: 'app/services/mail/mail.contract.ts', content: '' },
  { path: 'app/services/mail/mail.service.ts', content: '' },
  { path: 'app/services/mail/mail.fake.ts', content: '' },
  { path: 'app/services/storage/storage.contract.ts', content: '' },
  { path: 'app/services/storage/storage.service.ts', content: '' },
  { path: 'app/services/storage/storage.fake.ts', content: '' },
  { path: 'start/kernel.ts', content: '' },
  {
    path: 'app/features/health-check.controller.ts',
    content: "@GET({ url: '/health-check' })\n",
  },
  {
    path: 'app/features/administrator/users/users.validator.ts',
    content: "import { z } from '#core/validator';\n",
  },
  {
    path: 'app/features/administrator/users/archive/archive.controller.ts',
    content:
      "import AdministratorUserArchiveUseCase from './archive.use-case';\n" +
      "import { UserArchiveValidator } from '#features/administrator/users/users.validator';\n" +
      'export default class AdministratorUserArchiveController {}\n',
  },
  {
    path: 'app/features/administrator/users/archive/archive.use-case.ts',
    content: [
      "import { Env } from '#start/env';",
      'type Payload = { actor: Actor; id: string };',
      'export default class AdministratorUserArchiveUseCase {',
      '  execute(payload: Payload) {',
      '    try {',
      '      return Env.DATABASE_URL;',
      '    } catch (error) {',
      "      logger.error({ err: error }, '[administrator/users > archive][error]');",
      '      return left(',
      '        HTTPException.InternalServerError(',
      "          t('errors.internal'),",
      "          'ADMINISTRATOR_USER_ARCHIVE_ERROR',",
      '        ),',
      '      );',
      '    }',
      '  }',
      '}',
    ].join('\n'),
  },
  {
    path: 'app/features/administrator/users/archive/archive.e2e.spec.ts',
    content: '',
  },
  { path: 'start/env.ts', content: ENV },
]

export function run(
  changes: ReadonlyArray<SourceFile> = [],
  removed: ReadonlyArray<string> = [],
): Array<{ file: string; rule: string; line: number }> {
  const changed = new Set(changes.map((file) => file.path))
  const files = [
    ...BASE.filter(
      (file) => !changed.has(file.path) && !removed.includes(file.path),
    ),
    ...changes,
  ]
  return new PatternCheck(files, CONFIG)
    .run()
    .map(({ file, rule, line }) => ({ file, rule, line }))
}

export const USE_CASE =
  'app/features/administrator/users/archive/archive.use-case.ts'

export function useCase(body: string): SourceFile {
  return {
    path: USE_CASE,
    content: `import { Env } from '#start/env';\nexport default class AdministratorUserArchiveUseCase {\n${body}\n}\nEnv.DATABASE_URL;\n`,
  }
}
