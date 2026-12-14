import { describe, expect, it } from 'vitest'

import {
  run,
  USE_CASE,
  BASE,
  CONFIG,
} from '#scripts/pattern/pattern-check.fixtures'
import { PatternCheck } from '#scripts/pattern/pattern-check.rules'

/**
 * The tree and naming rules of `pattern:check`
 * (`scripts/pattern/pattern-check.tree.ts`), over the in-memory tree of
 * `pattern-check.fixtures.ts`.
 */
describe('pattern-check > tree and names', () => {
  it('the tree that meets the ruler has no finding', () => {
    expect(run()).toEqual([])
  })

  it('enforces the required floor directories and files (backend.md §1.1)', () => {
    const findings = run(
      [{ path: 'app/services/storage/storage.contract.ts', content: '' }],
      [
        'app/policies/user.policy.ts',
        'app/repositories/user/user.repository.ts',
        'app/core/response.ts',
        '../shared/src/either.ts',
        'app/services/mail/mail.fake.ts',
        'app/services/storage/storage.contract.ts',
      ],
    ).filter((finding) => finding.rule.startsWith('required-'))
    expect(findings).toEqual([
      { file: 'app/repositories', rule: 'required-directory', line: 1 },
      { file: 'app/policies', rule: 'required-directory', line: 1 },
      {
        file: '../shared/src/either.ts',
        rule: 'required-file',
        line: 1,
      },
      {
        file: 'app/core/response.ts',
        rule: 'required-file',
        line: 1,
      },
      {
        file: 'app/services/mail/mail.fake.ts',
        rule: 'required-file',
        line: 1,
      },
    ])
  })

  it('app/exceptions/ only holds http.exception.ts and handler.ts', () => {
    expect(
      run([{ path: 'app/exceptions/row-access.ts', content: '' }]),
    ).toEqual([
      {
        file: 'app/exceptions/row-access.ts',
        rule: 'exceptions-outside-floor',
        line: 1,
      },
    ])
  })

  it('an action outside a folder, a file that does not repeat the action and a validator outside the resource', () => {
    const findings = run([
      { path: 'app/features/welcome.controller.ts', content: '' },
      {
        path: 'app/features/administrator/users/archive/submit.controller.ts',
        content: '',
      },
      { path: 'app/features/administrator/_shared.validator.ts', content: '' },
      {
        path: 'app/features/administrator/users/_shared.trash.ts',
        content: '',
      },
    ])
    expect(findings).toContainEqual({
      file: 'app/features/welcome.controller.ts',
      rule: 'action-in-folder',
      line: 1,
    })
    expect(findings).toContainEqual({
      file: 'app/features/administrator/users/archive/submit.controller.ts',
      rule: 'file-repeats-action',
      line: 1,
    })
    expect(findings).toContainEqual({
      file: 'app/features/administrator/users/_shared.trash.ts',
      rule: 'action-in-folder',
      line: 1,
    })
    expect(findings).toContainEqual({
      file: 'app/features/administrator/_shared.validator.ts',
      rule: 'validator-per-resource',
      line: 1,
    })
  })

  it('a template method base shared by the module is _shared.<tema>.base.ts', () => {
    const useCaseFile = BASE.find((file) => file.path === USE_CASE)
    expect(
      run([
        {
          path: 'app/features/administrator/_shared.trash.base.ts',
          content: '',
        },
        {
          path: USE_CASE,
          content: `import { TrashUseCase } from '#features/administrator/_shared.trash.base';\n${useCaseFile?.content ?? ''}`,
        },
      ]),
    ).toEqual([])
  })

  it('the unit spec of a pure _shared lives beside it', () => {
    expect(
      run([
        { path: 'app/features/_shared.row-edit.unit.spec.ts', content: '' },
        {
          path: 'app/features/administrator/_shared.profile.unit.spec.ts',
          content: '',
        },
      ]),
    ).toEqual([])
    expect(
      run([
        {
          path: 'app/features/administrator/users/_shared.trash.unit.spec.ts',
          content: '',
        },
      ]),
    ).toContainEqual({
      file: 'app/features/administrator/users/_shared.trash.unit.spec.ts',
      rule: 'action-in-folder',
      line: 1,
    })
  })

  it('the health-check spec stays beside it, at the root of features/', () => {
    expect(
      run([{ path: 'app/features/health-check.e2e.spec.ts', content: '' }]),
    ).toEqual([])
    expect(
      run([{ path: 'app/features/welcome.spec.ts', content: '' }]),
    ).toContainEqual({
      file: 'app/features/welcome.spec.ts',
      rule: 'action-in-folder',
      line: 1,
    })
  })

  it('validator only in <resource>/<resource>.validator.ts', () => {
    expect(
      run([
        {
          path: 'app/features/administrator/users/archive/archive.validator.ts',
          content: '',
        },
      ]),
    ).toContainEqual({
      file: 'app/features/administrator/users/archive/archive.validator.ts',
      rule: 'validator-per-resource',
      line: 1,
    })
    expect(
      run([
        { path: 'app/features/administrator/users.validator.ts', content: '' },
      ]),
    ).toContainEqual({
      file: 'app/features/administrator/users.validator.ts',
      rule: 'validator-per-resource',
      line: 1,
    })
  })

  it('an action folder without <action>.e2e.spec.ts', () => {
    expect(
      run([], ['app/features/administrator/users/archive/archive.e2e.spec.ts']),
    ).toEqual([
      {
        file: 'app/features/administrator/users/archive/archive.e2e.spec.ts',
        rule: 'action-spec',
        line: 1,
      },
    ])
  })

  it('an action e2e spec without the e2e suffix is refused', () => {
    expect(
      run([
        {
          path: 'app/features/administrator/users/archive/archive.spec.ts',
          content: '',
        },
      ]),
    ).toContainEqual({
      file: 'app/features/administrator/users/archive/archive.spec.ts',
      rule: 'file-repeats-action',
      line: 1,
    })
    expect(
      run([{ path: 'app/features/health-check.spec.ts', content: '' }]),
    ).toContainEqual({
      file: 'app/features/health-check.spec.ts',
      rule: 'action-in-folder',
      line: 1,
    })
  })

  it('a class that does not derive from the path', () => {
    expect(
      run([
        {
          path: 'app/features/administrator/users/archive/archive.controller.ts',
          content: '\nexport default class UserArchiveController {}\n',
        },
      ]),
    ).toEqual([
      {
        file: 'app/features/administrator/users/archive/archive.controller.ts',
        rule: 'class-from-path',
        line: 2,
      },
    ])
  })

  it('singularizes a resource ending in -ches, -shes and -xes by dropping the -es', () => {
    expect(
      run([
        {
          path: 'app/features/workspace/file-batches/upload/upload.controller.ts',
          content:
            '\nexport default class WorkspaceFileBatchUploadController {}\n',
        },
      ]).filter((finding) => finding.rule === 'class-from-path'),
    ).toEqual([])
  })

  it('accepts services/<nome>/ and internal/<sub>/, rejects other nesting', () => {
    const findings = run([
      { path: 'app/services/cep/cep.service.ts', content: '' },
      {
        path: 'app/services/cep/internal/cep-cache/cep-cache.service.ts',
        content: '',
      },
      {
        path: 'app/services/cep/cep-lookup/cep-lookup.service.ts',
        content: '',
      },
    ]).filter((finding) => finding.rule === 'role-suffix')
    expect(findings.map((finding) => finding.file)).toEqual([
      'app/services/cep/cep-lookup/cep-lookup.service.ts',
    ])
  })

  it('rejects internal/ imported from outside its service', () => {
    const findings = run([
      {
        path: 'app/services/cep/internal/cep-cache/cep-cache.service.ts',
        content: '',
      },
      {
        path: 'app/services/cep/cep.service.ts',
        content:
          "import x from '#services/cep/internal/cep-cache/cep-cache.service';\n",
      },
      {
        path: 'app/features/account/profile/show/show.use-case.ts',
        content:
          "import x from '#services/cep/internal/cep-cache/cep-cache.service';\n",
      },
    ]).filter((finding) => finding.rule === 'internal-outside-module')
    expect(findings.map((finding) => finding.file)).toEqual([
      'app/features/account/profile/show/show.use-case.ts',
    ])
  })

  it('rejects the old -contract.service.ts form in services and extensions', () => {
    const findings = run([
      { path: 'app/services/cep/cep-contract.service.ts', content: '' },
      { path: 'app/services/cep/cep.service.ts', content: '' },
      {
        path: 'app/extensions/core/tools/demo/demo-contract.service.ts',
        content: '',
      },
    ]).filter((finding) => finding.rule === 'role-suffix')
    expect(findings.map((finding) => finding.file)).toEqual([
      'app/services/cep/cep-contract.service.ts',
      'app/extensions/core/tools/demo/demo-contract.service.ts',
    ])
  })

  it('rejects the old middleware triple beside the class', () => {
    const findings = run([
      {
        path: 'app/middleware/auth-middleware-contract.service.ts',
        content: '',
      },
      { path: 'app/middleware/auth-middleware.service.ts', content: '' },
    ])
    expect(findings).toEqual([
      {
        file: 'app/middleware/auth-middleware-contract.service.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/middleware/auth-middleware.service.ts',
        rule: 'role-suffix',
        line: 1,
      },
    ])
  })

  it('derives validator and payload names from the action path', () => {
    const findings = run([
      {
        path: 'app/features/administrator/users/users.validator.ts',
        content:
          "import { z } from '#core/validator';\n" +
          'export const AdministratorUserArchiveValidator = z.object({})\n' +
          'export type AdministratorUserArchiveRequestPayload = {}\n' +
          'export const UserArchiveValidator = z.object({})\n' +
          'export type AdministratorUserPurgePayload = {}\n',
      },
    ])
    expect(
      findings.filter((finding) => finding.rule === 'validator-from-path'),
    ).toEqual([
      {
        file: 'app/features/administrator/users/users.validator.ts',
        rule: 'validator-from-path',
        line: 4,
      },
      {
        file: 'app/features/administrator/users/users.validator.ts',
        rule: 'validator-from-path',
        line: 5,
      },
    ])
  })

  it('keeps migration and remodel runners in database/runners', () => {
    const findings = run([
      { path: 'database/runners/migration-runner.ts', content: '' },
      { path: 'database/shared/remodel-runner.ts', content: '' },
    ])
    expect(
      findings.filter((finding) => finding.rule === 'runner-outside-runners'),
    ).toEqual([
      {
        file: 'database/shared/remodel-runner.ts',
        rule: 'runner-outside-runners',
        line: 1,
      },
    ])
  })

  it('accepts the backend root tree and its registered exceptions only', () => {
    const findings = new PatternCheck(BASE, CONFIG, [
      'app',
      'resources',
      'prettier.config.js',
      '_types',
      'templates',
      '.prettierrc',
    ])
      .run()
      .filter((finding) => finding.rule === 'root-outside-tree')
      .map(({ file }) => file)

    expect(findings).toEqual(['templates', '.prettierrc'])
  })

  it('kebab-case and role suffix', () => {
    const findings = run([
      { path: 'app/models/team_member.ts', content: '' },
      { path: 'app/middleware/session-user.ts', content: '' },
      { path: 'app/services/storage/storage.helpers.ts', content: '' },
      { path: 'app/services/storage/upload.service.ts', content: '' },
      { path: 'app/services/queue/queue-worker.base.ts', content: '' },
      { path: 'app/services/date/date.fake.ts', content: '' },
      { path: 'app/services/date/clock.fake.ts', content: '' },
    ])
    expect(findings).toEqual([
      { file: 'app/models/team_member.ts', rule: 'kebab-case', line: 1 },
      {
        file: 'app/middleware/session-user.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/services/storage/storage.helpers.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/services/storage/upload.service.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/services/date/clock.fake.ts',
        rule: 'role-suffix',
        line: 1,
      },
    ])
  })

  it('domain and repositories keep their file roles', () => {
    const findings = run([
      { path: 'app/domain/menu/menu.entity.ts', content: '' },
      { path: 'app/domain/menu/menu.errors.ts', content: '' },
      { path: 'app/domain/menu/menu.unit.spec.ts', content: '' },
      { path: 'app/domain/menu/menu.helpers.ts', content: '' },
      { path: 'app/domain/shared/slug.value-object.ts', content: '' },
      { path: 'app/repositories/menu/menu.repository.ts', content: '' },
      { path: 'app/repositories/menu/menu.mongo.repository.ts', content: '' },
      { path: 'app/repositories/menu/menu.memory.repository.ts', content: '' },
      {
        path: 'app/repositories/menu/menu.repository.e2e.spec.ts',
        content: '',
      },
      { path: 'app/repositories/menu/table.repository.ts', content: '' },
      { path: 'app/repositories/unit-of-work/unit-of-work.ts', content: '' },
      {
        path: 'app/repositories/unit-of-work/unit-of-work.mongo.ts',
        content: '',
      },
      {
        path: 'app/repositories/unit-of-work/unit-of-work.memory.ts',
        content: '',
      },
      { path: 'app/repositories/menu/menu.ts', content: '' },
      { path: 'app/repositories/unit-of-work/unit-of-work.pg.ts', content: '' },
    ])
    expect(findings).toEqual([
      {
        file: 'app/domain/menu/menu.helpers.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/repositories/menu/table.repository.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/repositories/menu/menu.ts',
        rule: 'role-suffix',
        line: 1,
      },
      {
        file: 'app/repositories/unit-of-work/unit-of-work.pg.ts',
        rule: 'role-suffix',
        line: 1,
      },
    ])
  })

  it('domain and repositories only import inward', () => {
    const findings = run([
      {
        path: 'app/domain/menu/menu.entity.ts',
        content:
          "import { left } from '#core/either';\nimport { MENU_MODEL } from '#models/user';\n",
      },
      {
        path: 'app/repositories/menu/menu.repository.ts',
        content:
          "import { Menu } from '#domain/menu/menu.entity';\nimport x from '#services/slug/slug.service';\n",
      },
      { path: 'app/repositories/menu/menu.mongo.repository.ts', content: '' },
      {
        path: 'app/features/administrator/menus/create/create.use-case.ts',
        content: "import x from '#repositories/menu/menu.mongo.repository';\n",
      },
    ]).filter((finding) =>
      [
        'domain-imports-outside',
        'repository-imports-outside',
        'imports-repository-implementation',
      ].includes(finding.rule),
    )
    expect(findings).toEqual([
      {
        file: 'app/domain/menu/menu.entity.ts',
        rule: 'domain-imports-outside',
        line: 2,
      },
      {
        file: 'app/repositories/menu/menu.repository.ts',
        rule: 'repository-imports-outside',
        line: 2,
      },
      {
        file: 'app/features/administrator/menus/create/create.use-case.ts',
        rule: 'imports-repository-implementation',
        line: 1,
      },
    ])
  })

  it('the resource folder takes its presenter and refusal translator', () => {
    const findings = run([
      {
        path: 'app/features/administrator/menus/menus.presenter.ts',
        content: '',
      },
      {
        path: 'app/features/administrator/menus/_shared.menu-refusal.ts',
        content: '',
      },
      {
        path: 'app/features/administrator/menus/menus.helpers.ts',
        content: '',
      },
    ])
    expect(findings.map(({ file }) => file)).toEqual([
      'app/features/administrator/menus/menus.helpers.ts',
    ])
  })
})
