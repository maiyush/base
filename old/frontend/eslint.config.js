import comments from '@eslint-community/eslint-plugin-eslint-comments/configs'
import { tanstackConfig } from '@tanstack/eslint-config'
import pluginQuery from '@tanstack/eslint-plugin-query'
import pluginRouter from '@tanstack/eslint-plugin-router'
import vitest from '@vitest/eslint-plugin'
import { defineConfig, globalIgnores } from 'eslint/config'
import importX from 'eslint-plugin-import-x'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import playwright from 'eslint-plugin-playwright'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const HOUSE = {
  date: 'Data e hora: Luxon (tooling.md §0.1).',
  icon: 'Ícone: @phosphor-icons/react (tooling.md §0.1).',
  schema:
    'Schema: o `z` configurado de `@lowcodejs/shared` (tooling.md §0.1); VineJS só no backend Adonis.',
  // Rich content is Tiptap only: reading goes through the static renderer and
  // Markdown through `MarkdownManager` (_standards/frontend.md §8).
  markdown:
    'Conteúdo rico é só Tiptap: leia com `RichText` (`#/components/common/rich-text`) e converta Markdown com `MarkdownManager` (tooling.md §0.1).',
}

// One lib per role (`_standards/tooling.md` §0.1). `paths` matches the exact name;
// the subpath (`date-fns/locale`, `react-icons/fa`) only falls into
// `patterns` (_doc-lib/eslint.md#docs/latest/rules/no-restricted-imports).
const OUTSIDE_THE_HOUSE = [
  { name: 'date-fns', message: HOUSE.date },
  { name: 'dayjs', message: HOUSE.date },
  { name: 'moment', message: HOUSE.date },
  { name: 'lucide-react', message: HOUSE.icon },
  { name: 'react-icons', message: HOUSE.icon },
  { name: '@tabler/icons-react', message: HOUSE.icon },
  { name: 'zod', message: HOUSE.schema },
  { name: 'yup', message: HOUSE.schema },
  { name: 'react-markdown', message: HOUSE.markdown },
  { name: 'marked', message: HOUSE.markdown },
  { name: 'markdown-it', message: HOUSE.markdown },
]

const OUTSIDE_PATTERNS = {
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
}

const VINE_PATTERN = {
  group: ['@vinejs/vine', '@vinejs/vine/*'],
  message:
    'Schema: Zod, de `@lowcodejs/shared`; VineJS só no backend Adonis (tooling.md §0.1).',
}

export default defineConfig([
  // Base of the ruler (`_standards/tooling.md` §4.1): the typed typescript-eslint
  // preset, which turns on `no-floating-promises`, `no-misused-promises`
  // and the `no-unsafe-*` (_doc-lib/eslint.md#getting-started/typed-linting). The
  // `tanstackConfig` comes on top with the import, node and style rules the
  // project already followed.
  ...tseslint.configs.recommendedTypeChecked,
  ...tanstackConfig,
  // `eslint-disable` without a reason next to it does not pass, and a
  // directive that no longer silences anything is an error, not a warning
  // (_standards/tooling.md §4.1, §10.2;
  // _doc-lib/eslint.md#eslint-plugin-eslint-comments/rules/require-description).
  comments.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: { '@eslint-community/eslint-comments/require-description': 'error' },
  },
  /*
    The eight TanStack Query rules. None of them ran (`@tanstack/eslint-config`
    does not bring the plugin), and they mechanically enforce what this port
    established by hand:

    - `prefer-query-options`: loose `queryKey`/`queryFn` outside the helper. It is
      the rule behind "always `queryOptions()`", which makes `beforeLoad` and
      the component use literally the same key.
    - `mutation-property-order`: the `...options` order before `mutationFn`.
      Reversed, the caller overrides `mutationFn` with no symptom.
    - `exhaustive-deps`: a variable used in `queryFn` and missing from `queryKey`;
      the library's most silent defect, the cache serving another id's data.
    - `stable-query-client`: a `QueryClient` created inside render.
    - `no-void-query-fn`, `infinite-query-property-order`,
      `no-rest-destructuring`, `no-unstable-deps`.
  */
  ...pluginQuery.configs['flat/recommended'],
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // Outside `recommended`, and the one that holds the philosophy up: loose `queryKey` and
      // `queryFn`, outside `queryOptions()`, are what make `beforeLoad`
      // and the component build different keys and the screen fetch twice,
      // with no visible symptom.
      '@tanstack/query/prefer-query-options': 'error',
    },
  },
  /*
    The two TanStack Router rules
    (tanstack.com/router/latest/docs/eslint/eslint-plugin-router):

    - `create-route-property-order` (warn): `validateSearch`/`params` before
      `beforeLoad`/`loader`. Out of order, the type inference of the following
      steps breaks.
    - `route-param-names` (error): invalid route parameter name.
  */
  ...pluginRouter.configs['flat/recommended'],
  /*
    Accessibility rules (github.com/jsx-eslint/eslint-plugin-jsx-a11y).
    `flatConfigs.recommended` does not define `files`: without the cut it would
    also apply to `eslint.config.js`.
  */
  {
    ...jsxA11y.flatConfigs.recommended,
    files: ['**/*.tsx'],
  },
  {
    /*
      `label-has-associated-control` only knows raw `<label>` and `<input>`.
      The design system `Label`/`FieldLabel` render `<label>`, and
      `Input`/`Textarea`/`Checkbox`/`Switch`/`SelectTrigger` render the
      labelable control (input, textarea, button). Without the list the rule
      sees neither the label nor the control (options in
      the plugin's docs/rules/label-has-associated-control.md).
      `either`: `htmlFor` or nesting the control in the label both count; both
      forms associate in HTML. `depth: 3` reaches `SelectTrigger`, which lives
      inside `Select`.
    */
    files: ['**/*.tsx'],
    rules: {
      'jsx-a11y/label-has-associated-control': [
        'error',
        {
          labelComponents: ['Label', 'FieldLabel'],
          controlComponents: [
            'Input',
            'Textarea',
            'Checkbox',
            'Switch',
            'SelectTrigger',
          ],
          assert: 'either',
          depth: 3,
        },
      ],
    },
  },
  {
    // The skeleton repeats the form with `FieldLabel` over a `Skeleton`, only
    // so the layout does not jump when the data arrives. There is no control to
    // associate: the label is placeholder decoration.
    files: ['**/*-skeleton.tsx'],
    rules: {
      'jsx-a11y/label-has-associated-control': 'off',
    },
  },
  /*
    Raw HTML and XSS (_standards/tooling.md §4.2): rich text renders through the
    single component of `components/common/rich-text`, never through
    `dangerouslySetInnerHTML`, `innerHTML` or `insertAdjacentHTML`. The only
    `<style>` built as a string lives in `components/ui/chart.tsx`, with a
    color allowlist instead of escaping and the disable with its reason beside it.
  */
  {
    files: ['src/**/*.{ts,tsx}'],
    // Tests build DOM fixtures from literals they own; nothing there ships.
    ignores: ['**/*.test.{ts,tsx}'],
    plugins: { react },
    rules: {
      'react/no-danger': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'XSS: renderize pelo React.' },
        {
          property: 'insertAdjacentHTML',
          message: 'XSS: renderize pelo React.',
        },
        // Deprecated in TanStack Query 5 in favour of `query()`; they leave in
        // the next major. Same semantics: `query()` honours `staleTime`, and a
        // prefetch becomes `void queryClient.query(...).catch(noop)`.
        ...['fetchQuery', 'prefetchQuery', 'ensureQueryData'].map(
          (property) => ({
            property,
            message: 'Use queryClient.query() (frontend.md §2.1).',
          }),
        ),
      ],
    },
  },
  /*
    React Hooks with the React Compiler rules (`purity`, `refs`,
    `immutability`, `set-state-in-effect`, `static-components`, `use-memo`...)
    through the plugin's flat preset, which the compiler enabled in `vite.config.ts`
    asks for (_standards/tooling.md §4.2, _standards/frontend.md §9.1;
    _doc-lib/eslint.md#reference/eslint-plugin-react-hooks).
  */
  {
    ...reactHooks.configs.flat.recommended,
    files: ['**/*.{ts,tsx}'],
  },
  // `routeTree.gen.ts` is generated by the router plugin and opens with a
  // blanket `eslint-disable`; it is not code anyone edits.
  globalIgnores([
    'dist',
    'node_modules',
    // Build and dev output of Vite/Nitro, and the Playwright run artifacts.
    '.output',
    '.nitro',
    '.tanstack',
    'e2e/results',
    'src/routeTree.gen.ts',
    // Paraglide output, compiled from `messages/`: format of the compiler.
    'src/paraglide',
  ]),
  {
    files: ['**/*.{js,mjs,ts,mts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        // `projectService` finds each file's tsconfig on its own
        // (`_standards/tooling.md` §4); the `project: true` that `tanstackConfig`
        // turns on is removed so the two do not compete.
        project: false,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'import-x': importX,
    },
    settings: {
      // The `#/` alias is an internal import, not an external package.
      'import-x/internal-regex': '^#/',
    },
    rules: {
      // A loose promise is how a rejection escapes without an owner. A fire that does not
      // need to wait (navigate, invalidate) is marked with `void`, and it is
      // written down that it is on purpose. An async function where a `void` return is expected
      // (JSX attribute handler, API callback) goes through a named function that
      // handles the rejection: the rule keeps its defaults, without the attribute
      // exemption (_doc-lib/eslint.md#rules/no-misused-promises,
      // typescript-eslint.io/rules/no-misused-promises).
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
        },
      ],
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowTypedFunctionExpressions: true,
        },
      ],
      '@typescript-eslint/no-unnecessary-condition': 'off',
      // Never `console` (_standards/tooling.md §4.1; _doc-lib/eslint.md,
      // eslint.org/docs/latest/rules/no-console): a caught error becomes screen
      // (toast, boundary) and what the boundary catches React already reports through
      // the root `onCaughtError`; a command line script writes to
      // `process.stdout`/`stderr`. It also catches a forgotten debug log.
      'no-console': 'error',
      // No code built from a string (_standards/tooling.md §4.1).
      'no-eval': 'error',
      'no-new-func': 'error',
      '@typescript-eslint/no-implied-eval': 'error',
      // A file that grows beyond this asks to be split (house opinion). `warn`
      // only fails because the lint script runs with `--max-warnings 0`
      // (_standards/tooling.md §4.1; _doc-lib/eslint.md#docs/latest/rules/max-lines).
      'max-lines': [
        'warn',
        { max: 1000, skipBlankLines: true, skipComments: true },
      ],
      // The router interrupts `beforeLoad`/`loader` through `throw redirect()` and
      // `throw notFound()`, and neither is an `Error`: it is the library
      // contract (tanstack.com/router/latest/docs/guide/navigation), and the
      // rule accepts the list by type (typescript-eslint.io/rules/only-throw-error).
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allow: [
            {
              from: 'package',
              package: '@tanstack/router-core',
              name: ['Redirect', 'NotFoundError'],
            },
          ],
        },
      ],
      // Destructuring with rest to remove a key from the object is the way to
      // omit without `delete`; the option belongs to the rule itself
      // (typescript-eslint.io/rules/no-unused-vars, `ignoreRestSiblings`).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { ignoreRestSiblings: true },
      ],
      // External -> internal alias (`#/`, `@lowcodejs/shared`) ->
      // relative, with a blank line between the groups (`_standards/tooling.md`
      // §4.1). The `tanstackConfig` `import/order` is removed so it does not require another
      // order on top.
      'import/order': 'off',
      'import-x/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            ['parent', 'sibling', 'index'],
          ],
          // `@lowcodejs/shared` resolves through node_modules and would be `external`
          // without the pathGroup (_doc-lib/eslint.md#un-ts/eslint-plugin-import-x/docs/rules/order).
          pathGroups: [
            { pattern: '#**', group: 'internal' },
            { pattern: '@lowcodejs/**', group: 'internal' },
          ],
          // The default (`builtin`, `external`, `object`) does not match an `external`
          // import against `pathGroups`, and the `@lowcodejs/**` above would never
          // match: checked with a real import, which fell among the external ones.
          pathGroupsExcludedImportTypes: ['builtin'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc' },
        },
      ],
    },
  },
  {
    // JavaScript has no types for the typed rules to ask for, nor return
    // annotations to write: the `.js`/`.mjs` (root configs, CI
    // scripts) keep the untyped rules
    // (_doc-lib/eslint.md#users/configs, `disable-type-checked`).
    files: ['**/*.{js,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { '@typescript-eslint/explicit-function-return-type': 'off' },
  },
  {
    // code-style applied to EVERY .ts/.tsx (src); nothing escapes.
    // Exception: routeTree.gen.ts (generated). `components/ui/` (shadcn) follows the
    // same rules (`_standards/tooling.md` §4.2). `as const`
    // stays allowed; runtime-boundary/lib-forced casts use a
    // justified one-off eslint-disable.
    //
    // Only rules 1–4 are enforced here: they are native to ESLint/typescript-
    // eslint. Rules 5, 6 and 7 (Merge instead of `&`, lookup object, async/await
    // instead of a .then chain) depended on a local plugin that was removed;
    // today they only live in the `code-pattern` skill, checked in the diff review.
    files: ['**/*.{ts,tsx}'],
    ignores: ['src/routeTree.gen.ts'],
    rules: {
      // rule 1: no ternary as control flow (?? / ?. / && stay free).
      'no-ternary': 'error',
      // rule 3: no `as` (assertion). `as const` stays allowed.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      // rule 2: no unnecessary `any`.
      '@typescript-eslint/no-explicit-any': 'error',
      // rule 4: always `type`, never `interface` (augmentation in .d.ts /
      // `declare module` does not fire; it is a language limit, not style).
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      // no `!` non-null: the narrowing exists or the guard is missing (typescript.md §1).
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
      // DI always, `new` never (_standards/tooling.md §4). Test doubles
      // (`Fake*`, `Stub*`, `Null*`, `Noop*`) and the platform `AbortController`
      // are left out.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'NewExpression[callee.name=/^(?!Fake|Stub|Null|Noop|Abort)\\w*(Service|UseCase|Policy|Controller|Repository|Seeder)$/]',
          message: 'Colaborador vem do container, nao de `new`.',
        },
      ],
    },
  },
  {
    // One lib per role in every file (`_standards/tooling.md` §0.1). Zod comes
    // configured from `@lowcodejs/shared` (locale and house messages), and so do
    // the validators (`_standards/frontend.md` §4).
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: OUTSIDE_THE_HOUSE,
          patterns: [OUTSIDE_PATTERNS, VINE_PATTERN],
        },
      ],
    },
  },
  {
    // A Zod schema block (`z.object`, `z.string().trim()`...) does not
    // annotate its return: the type of a schema is the one inferred from it, never a `type`
    // written beside it, because two places describing the same shape
    // diverge (`_standards/typescript.md` §2). Annotating the block would mean retyping the
    // whole schema chain in the signature.
    files: ['src/integrations/react-hook-form/form-schema.ts'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
    },
  },
  {
    // rule 4 (type not interface) does not apply to module augmentation
    // `.d.ts`: TS requires `interface` for declaration merging (`type` does not
    // work). E.g. lib/tanstack-table.d.ts.
    files: ['**/*.d.ts'],
    rules: {
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
  {
    // A focused or skipped test fails the lint, not the review: `.skip` only
    // with `eslint-disable-next-line` plus the reason and the task
    // (_standards/tooling.md §4.2, §10.1; github.com/vitest-dev/eslint-plugin-vitest, not in _doc-lib).
    files: ['src/**/*.test.{ts,tsx}'],
    plugins: { vitest },
    rules: {
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
    },
  },
  {
    // Fixed waits, `networkidle`, focused and skipped tests fail the lint
    // (_standards/tooling.md §4.2; _doc-lib/eslint.md#mskelton/eslint-plugin-playwright).
    files: ['e2e/**/*.ts'],
    ...playwright.configs['flat/recommended'],
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-networkidle': 'error',
      'playwright/no-focused-test': 'error',
      // A conditional `test.skip(condition, reason)` skips by environment
      // (no S3, no AI key, offline), as the Playwright docs describe; a bare
      // `.skip` still fails.
      'playwright/no-skipped-test': ['error', { allowConditional: true }],
      // No branching inside a test: a condition becomes its own test, a
      // parameterized case, a fixture (`cleanup`) or `test.skip(condition,
      // reason)`; one hook per kind per level (task 6.113;
      // _doc-lib/eslint.md#mskelton/eslint-plugin-playwright,
      // _doc-lib/playwright.md#docs/test-annotations).
      'playwright/no-conditional-in-test': 'error',
      'playwright/no-conditional-expect': 'error',
      'playwright/no-duplicate-hooks': 'error',
    },
  },
  {
    // A setup project seeds data and saves the login state; it has nothing to
    // assert (playwright.dev/docs/auth).
    files: ['e2e/**/*.setup.ts'],
    rules: { 'playwright/expect-expect': 'off' },
  },
])
