import type { IConfiguration } from 'dependency-cruiser'

/**
 * Layer direction and cycles (`_standards/domain.md` §8, the table of
 * `_standards/architecture.md` §2). Every rule is `severity: 'error'`: the
 * default is `warn`, and the exit code counts only errors
 * (_doc-lib/dependency-cruiser.md#doc/rules-reference.md). Specs stay out of
 * the layer rules: a spec builds what it tests.
 *
 * Passed by `depcruise app --config scripts/depcruise.config.ts`
 * (_doc-lib/dependency-cruiser.md#doc/cli.md).
 *
 * Violations the structural migration (TASKS 6.4, 6.15-6.21) still has to
 * clear live in `.dependency-cruiser-known-violations.json`, read by
 * `--ignore-known`: a new one fails, a fixed one leaves the file.
 */
const NOT_SPEC = '\\.spec\\.ts$'

/**
 * Vendor SDKs in `package.json`: resolved under `node_modules/`, or the bare
 * name when unresolved.
 */
const VENDOR_SDK =
  '(^|node_modules/)(@aws-sdk/[^/]+|@modelcontextprotocol/sdk|bullmq|ioredis|nodemailer|socket\\.io)(/|$)'

export default {
  forbidden: [
    {
      name: 'no-circular',
      comment:
        'a cycle is hidden coupling, and an undefined injection in Fastify',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-imports-only-core',
      comment: 'core/ is the transversal mechanism: it imports no other layer',
      severity: 'error',
      from: { path: '^app/core/', pathNot: NOT_SPEC },
      to: { path: '^app/', pathNot: '^app/core/' },
    },
    {
      name: 'domain-imports-only-core',
      comment: 'domain/ knows no database, HTTP or framework',
      severity: 'error',
      from: { path: '^app/domain/', pathNot: NOT_SPEC },
      to: { path: '^app/', pathNot: '^app/(core|domain)/' },
    },
    {
      name: 'repository-imports-domain-models-core',
      comment: 'repositories/ hold persistence only',
      severity: 'error',
      from: { path: '^app/repositories/', pathNot: NOT_SPEC },
      to: { path: '^app/', pathNot: '^app/(core|domain|models|repositories)/' },
    },
    {
      name: 'model-imports-only-core',
      comment: 'models/ are the stored shape',
      severity: 'error',
      from: { path: '^app/models/', pathNot: NOT_SPEC },
      to: { path: '^app/', pathNot: '^app/(core|models)/' },
    },
    {
      name: 'models-only-in-repositories',
      comment: 'only repositories/ read a model',
      severity: 'error',
      from: {
        path: '^app/(features|services|policies|middleware|hooks|extensions)/',
        // An extension repeats the tree (`architecture.md` §3.1): its
        // repositories read models like `app/repositories/` does.
        pathNot: [NOT_SPEC, '^app/extensions/[^/]+/[^/]+/[^/]+/repositories/'],
      },
      to: { path: '^app/models/' },
    },
    {
      name: 'service-imports-only-core',
      comment: 'services/ wrap external integrations behind a contract',
      severity: 'error',
      from: { path: '^app/services/', pathNot: NOT_SPEC },
      to: {
        path: '^app/(domain|features|policies|middleware|extensions|hooks)/',
      },
    },
    {
      name: 'policy-imports-core-domain',
      comment: 'a policy decides over a record, without querying',
      severity: 'error',
      from: { path: '^app/policies/', pathNot: NOT_SPEC },
      to: { path: '^app/', pathNot: '^app/(core|domain|policies)/' },
    },
    {
      name: 'exceptions-import-only-core',
      severity: 'error',
      from: { path: '^app/exceptions/', pathNot: NOT_SPEC },
      to: { path: '^app/', pathNot: '^app/(core|exceptions)/' },
    },
    {
      name: 'feature-does-not-import-another-feature',
      comment:
        'what two features share goes up to domain, repository or service; ' +
        'the root and module `_shared` are the named exception',
      severity: 'error',
      from: { path: '(^app/features/)([^/]+)/', pathNot: NOT_SPEC },
      to: {
        path: '^$1',
        pathNot: ['$1$2/', '^app/features/_shared\\.[^/]+\\.ts$'],
      },
    },
    {
      name: 'vendor-sdk-only-in-adapter',
      comment:
        'the vendor SDK type stays in services/<name>/<name>.service.ts, ' +
        'the adapter: not in the contract, the fake, a feature or an ' +
        'extension (backend.md §5.3, the §7 net)',
      severity: 'error',
      from: {
        path: '^app/',
        pathNot: [NOT_SPEC, '^app/services/.+\\.service\\.ts$'],
      },
      to: { path: VENDOR_SDK },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    // The pnpm symlink kept as is: the SDK resolves to `node_modules/<pkg>/`,
    // not to the versioned `.pnpm/<pkg>@x.y.z/` store path, so a known
    // violation survives an upgrade (options-reference.md#preservesymlinks).
    preserveSymlinks: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'development'],
      extensions: ['.ts', '.js'],
    },
  },
} satisfies IConfiguration
