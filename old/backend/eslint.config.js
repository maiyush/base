import js from '@eslint/js'
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs'
import vitest from '@vitest/eslint-plugin'
import { defineConfig } from 'eslint/config'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'
import importX from 'eslint-plugin-import-x'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Per-symbol `new` allowlist (_standards/backend.md §2.1). Only a class whose name
// matches the selector and that a library's API forces to instantiate goes in;
// each entry with its reason. Empty, the `:not` becomes `^()$`, which matches
// no name.
const NEW_ALLOWLIST = [
  // `turndown`: the HTML -> Markdown conversion only exists as an instance of the
  // lib's class (`database/migrations/_shared.rich-text-html.ts`).
  'TurndownService',
  // `fastify`: the constructor's `logController` option takes an instance
  // of the class the lib exports (`start/kernel.ts`).
  'LogController',
]

const NEW_SELECTOR =
  'NewExpression[callee.name=/(Service|UseCase|Policy|Controller|Repository|Seeder)$/]' +
  `:not([callee.name=/^(${NEW_ALLOWLIST.join('|')})$/])`

// DI always, `new` never: a collaborator comes from the container
// (_standards/tooling.md §4, _standards/backend.md §2.1).
const NO_NEW_COLLABORATOR = {
  selector: NEW_SELECTOR,
  message:
    'Colaborador vem do container: injete por construtor (backend.md §2.1).',
}

// One lib per role (_standards/tooling.md §0.1), the same list in the three
// packages. `paths` matches the exact name; a subpath only falls into `patterns`.
const OUTSIDE_THE_HOUSE = [
  { name: 'date-fns', message: 'Data e hora: Luxon (tooling.md §0.1).' },
  { name: 'dayjs', message: 'Data e hora: Luxon (tooling.md §0.1).' },
  { name: 'moment', message: 'Data e hora: Luxon (tooling.md §0.1).' },
  {
    name: 'lucide-react',
    message: 'Ícone: @phosphor-icons/react (tooling.md §0.1).',
  },
  {
    name: 'react-icons',
    message: 'Ícone: @phosphor-icons/react (tooling.md §0.1).',
  },
  {
    name: '@tabler/icons-react',
    message: 'Ícone: @phosphor-icons/react (tooling.md §0.1).',
  },
  { name: 'yup', message: 'Schema: Zod (tooling.md §0.1).' },
  {
    name: '@vinejs/vine',
    message: 'Schema: Zod; VineJS só no backend Adonis (tooling.md §0.1).',
  },
  { name: 'react-markdown', message: 'Markdown: Tiptap (tooling.md §0.1).' },
  { name: 'marked', message: 'Markdown: Tiptap (tooling.md §0.1).' },
  { name: 'markdown-it', message: 'Markdown: Tiptap (tooling.md §0.1).' },
]

const NO_WALL_CLOCK = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'O agora vem de DateContract.now(), injetado.',
  },
  {
    selector:
      "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: 'O agora vem de DateContract.now(), injetado.',
  },
]

// `defineConfig` from `eslint/config` instead of the loose array and the
// deprecated `tseslint.config(...)`; the preset is `recommendedTypeChecked`,
// with the type coming from `projectService` (_standards/tooling.md §4.1;
// _doc-lib/eslint.md#packages/typescript-eslint,
// #getting-started/typed-linting).
export default defineConfig([
  ...tseslint.configs.recommendedTypeChecked,
  // `eslint-disable` without a reason next to it does not pass, and a
  // directive that no longer silences anything is an error, not a warning
  // (_standards/tooling.md §4.1, §10.2;
  // _doc-lib/eslint.md#eslint-plugin-eslint-comments/rules/require-description).
  comments.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    languageOptions: {
      parserOptions: {
        // The root config files (`*.config.*`, `vitest.shared.ts`) stay outside the tsconfig, which is only for the
        // application: the service's default project covers both globs without `**`,
        // with the `tsconfig.json` options (`bundler` resolution, which finds
        // `vitest/config`) (_doc-lib/eslint.md#packages/parser).
        projectService: {
          allowDefaultProject: ['*.js', '*.ts'],
          defaultProject: './tsconfig.json',
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@eslint-community/eslint-comments/require-description': 'error',
      // The framework logger, never `console` (_standards/backend.md §2 item 9;
      // _doc-lib/eslint.md#docs/latest/rules/no-console). A CLI script writes
      // to `process.stdout`.
      'no-console': 'error',
      // Code from outside only runs in isolated-vm (_standards/tooling.md §4.1,
      // _standards/backend-fastify.md §13.2).
      'no-eval': 'error',
      'no-new-func': 'error',
      '@typescript-eslint/no-implied-eval': 'error',
      // A file that grows past this asks to be split (house opinion). `warn`
      // only fails because the lint script runs with `--max-warnings 0`
      // (_standards/tooling.md §4.1; _doc-lib/eslint.md#docs/latest/rules/max-lines).
      'max-lines': [
        'warn',
        { max: 1000, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts}'],
    languageOptions: {
      globals: globals.node,
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'import-x': importX,
    },
    rules: {
      ...js.configs.recommended.rules,
      // The base `no-unused-vars` rule gives false positives on TS parameter
      // properties (`constructor(private readonly x)` — used via
      // `this.x`). Turned off in favor of the TS-aware version, which understands
      // parameter properties. Intentionally unused params/vars/errors
      // use the `_` prefix. Replaces the top-level /* eslint-disable no-unused-vars */
      // previously spread across the impls.
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowTypedFunctionExpressions: true,
        },
      ],
      // An empty import block (`import {} from '#core/...'`) becomes a
      // side-effect import in the build: tsup's fixAliasPlugin only rewrites the
      // alias when there is a `from`, so the alias leaks into the .js and the container
      // dies with ERR_MODULE_NOT_FOUND.
      'import-x/no-empty-named-blocks': 'error',
      // external -> internal alias (`#...`, `@lowcodejs/shared`) -> relative, with
      // a blank line between the groups (_standards/tooling.md §4.1). The
      // `@lowcodejs/shared` resolves through node_modules and would fall into `external`
      // without the pathGroup (_doc-lib/eslint.md#un-ts/eslint-plugin-import-x/docs/rules/order).
      'import-x/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            ['parent', 'sibling', 'index'],
          ],
          pathGroups: [
            { pattern: '#**', group: 'internal' },
            { pattern: '@lowcodejs/**', group: 'internal' },
          ],
          'newlines-between': 'always',
          alphabetize: { order: 'asc' },
        },
      ],
      // `import type` autofix. Does not break the fastify-decorators DI: with
      // `experimentalDecorators` and `emitDecoratorMetadata` in the tsconfig, the
      // rule does not report a file that has a decorator, where the imported class
      // must exist at runtime for `reflect-metadata`. Lives alongside
      // `verbatimModuleSyntax` (_standards/tooling.md §4.1;
      // _doc-lib/eslint.md#rules/consistent-type-imports).
      '@typescript-eslint/consistent-type-imports': 'error',
      // Allows ?. and ?? even when TypeScript thinks they are unnecessary
      '@typescript-eslint/no-unnecessary-condition': 'off',
      // One lib per role (`_standards/tooling.md` §0.1): `paths` matches the exact
      // name and a subpath (`date-fns/locale`, `zod/v4`) only falls into
      // `patterns` (_doc-lib/eslint.md#docs/latest/rules/no-restricted-imports).
      'no-restricted-imports': [
        'error',
        {
          paths: OUTSIDE_THE_HOUSE,
          patterns: [
            {
              group: [
                'date-fns/*',
                'dayjs/*',
                'moment/*',
                'lucide-react/*',
                'react-icons/*',
                '@tabler/icons-react/*',
                'zod/*',
                'yup/*',
                'remark-*',
                'rehype-*',
              ],
              message: 'Biblioteca fora da casa (tooling.md §0.1).',
            },
          ],
        },
      ],
    },
    settings: {
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          project: './tsconfig.json',
          alwaysTryTypes: true,
        }),
      ],
    },
  },
  {
    // code-style applied to the WHOLE backend (application, extensions, database,
    // hooks, config, test, bin, start...) — nothing escapes. `as const` stays
    // allowed; runtime boundary casts use a justified one-off disable.
    //
    // Only rules 1–4 are enforced here: they are native to ESLint/typescript-
    // eslint. Rules 5, 6 and 7 (Merge instead of `&`, lookup object, async/await
    // instead of a .then chain) and the `services/<entidade>/internal/**` boundary
    // depended on a local plugin that was removed — today they live only in the
    // `code-pattern` skill, enforced in the diff review.
    files: ['**/*.ts'],
    rules: {
      // rule 1: no ternary as control flow (?? / ?. / && stay free,
      // they are not ternaries). Each legitimate inline hit uses a one-off disable.
      'no-ternary': 'error',
      // rule 3: no `as` (assertion). `as const` stays allowed.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        {
          assertionStyle: 'never',
        },
      ],
      // rule 2: no unnecessary `any`.
      '@typescript-eslint/no-explicit-any': 'error',
      // rule 4: always `type`, never `interface` (augmentation in .d.ts /
      // `declare module` does not trigger — it is a language limit, not style).
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      // no `!` non-null: either the narrowing exists or the guard is missing (typescript.md §1).
      '@typescript-eslint/no-non-null-assertion': 'error',
      // compiler suppression only with `@ts-expect-error <reason>`, which breaks
      // when the error goes away; `@ts-ignore` hides it forever (typescript.md §1).
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': 'allow-with-description',
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
        },
      ],
      'no-restricted-syntax': ['error', NO_NEW_COLLABORATOR],
      // A floating promise and an unowned rejection, the class of defect that brought
      // the process down; a promise where void is expected and a silent error. They already come in
      // `recommendedTypeChecked`; they stay declared because they belong to the ruler.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  {
    // The clock comes from the injected contract (`DateContract.now()`), so the
    // test can pin the instant (_standards/domain.md §10, §11). `new Date(value)`
    // converts and stays free; only "now" is enforced. The collaborator `new` rule
    // is repeated because the `no-restricted-syntax` option replaces,
    // it does not add. Applies to `features/`, `services/` and `domain/`.
    files: [
      'app/features/**/*.ts',
      'app/services/**/*.ts',
      'app/domain/**/*.ts',
    ],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': ['error', NO_NEW_COLLABORATOR, ...NO_WALL_CLOCK],
    },
  },
  {
    // The unit test instantiates the use-case with the in-memory implementation and the
    // `.fake.ts` doubles (_standards/DECISIONS.md #116, backend.md §2.1). No
    // per-directory override (#158): a `new` exception outside here is per
    // symbol, in `NEW_ALLOWLIST`.
    files: ['**/*.unit.spec.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // The repository contract test runs the same cases on the in-memory
    // implementation, which the container does not register: the ruler's model creates it with
    // `new` (_standards/domain.md §5.4).
    files: ['**/*.repository.e2e.spec.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // Generated by `pnpm openapi:generate` (the schema of each route): not
    // edited nor split by hand.
    files: ['**/*.generated.ts'],
    rules: { 'max-lines': 'off' },
  },
  {
    // rule 4 (type, not interface) does not apply to a module augmentation `.d.ts`:
    // TS requires `interface` for declaration merging (`type` does not
    // work). E.g. _types/fastify*.d.ts (`declare module 'fastify'`).
    files: ['**/*.d.ts'],
    rules: {
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
  {
    // code-style: abstract contracts declare named params in the signatures
    // (they document the interface) that are not used in the body — there is no body. This
    // override turns off no-unused-vars only in those files, replacing the
    // top-level /* eslint-disable no-unused-vars */ previously spread across each one.
    files: [
      '**/*-contract.repository.ts',
      '**/*-contract.service.ts',
      '**/*.contract.ts',
      'app/repositories/**/*.repository.ts',
    ],
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
  {
    // The blocks of a validator are functions that return a schema node. A
    // field map multiplies the type parameters (`z.ZodObject<{...}, z.core.$strip>`),
    // so the annotation would end up hiding the rule instead of documenting it.
    // Inference says the same thing, and the editor shows it better.
    files: [
      '**/_shared.validator.ts',
      '**/*.validator.ts',
      'app/core/validator.ts',
      '**/settings-schema.ts',
    ],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
    },
  },
  {
    // Specs and the test helpers and fixtures read values the library types as
    // `any`: the supertest response body (`Response.body`, ~2,250
    // accesses like `.body.data[0]._id` in e2e) and the `mongodb` driver's `Document`
    // (`{ [key: string]: any }`, ~95 accesses like
    // `out.$set.name` in the model unit test). Typing each assertion read
    // needs a parser per route, work for its own task; until then the
    // `no-unsafe-*` family of `recommendedTypeChecked` stays off only in test
    // code, and the application code stays enforced
    // (_doc-lib/eslint.md#users/configs).
    files: ['**/*.spec.ts', 'tests/*-fixtures.ts', '**/test/helpers.*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  {
    // The in-memory repository, the unit double and the fixture implement
    // a contract that returns a `Promise`, with no I/O to wait for. The `async` stays
    // on purpose: the double's `throw` becomes a rejection, as in the real
    // implementation, and that is the case the rule's page says not to enforce ("When Not
    // To Use It", eslint.org/docs/latest/rules/require-await). There are ~750
    // occurrences; switching to `Promise.resolve` would turn the rejection error
    // into a synchronous exception.
    files: [
      '**/*.memory.repository.ts',
      // The Fastify hook returns a thenable even without `await`: the
      // `onSend`/`preSerialization` runner only continues the chain with a promise, and the
      // `onRequest` one treats an `async` function as one that does not call `done`
      // (fastify.dev/docs/latest/Reference/Hooks).
      'app/hooks/**/*.service.ts',
      '**/*.spec.ts',
      'tests/*-fixtures.ts',
    ],
    rules: { '@typescript-eslint/require-await': 'off' },
  },
  {
    // Migrations and remodels that already ran are not edited (docs/RULES.md §2):
    // the typed rules that ask for code changes stay off on them, and
    // a new migration is born under the whole rule. Open question for the owner:
    // accept type-only edits on the old ones to remove this block.
    files: [
      'database/migrations/[0-9]*-migrate-*.ts',
      'database/remodels/*.ts',
    ],
    rules: {
      // They build `SlugService` and the like by hand: they run without a container
      // (_standards/backend.md §2.1, the `database/` exemption in Fastify).
      'no-restricted-syntax': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
    },
  },
  {
    // A focused or skipped test fails the lint, not the review: `.skip` only
    // with `eslint-disable-next-line` plus the reason and the task
    // (_standards/tooling.md §4.2, §10.1; github.com/vitest-dev/eslint-plugin-vitest, not in _doc-lib).
    files: ['**/*.spec.ts'],
    plugins: { vitest },
    rules: {
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
    },
  },
  {
    // `scripts/*.mjs` are the plain JS scripts that came from the root `scripts/`
    // folder (extension generator, catalog and validator parity), without
    // lint there: outside the TS project.
    ignores: ['node_modules', 'build', 'scripts/*.mjs'],
  },
])
