import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const run = promisify(execFile)

/**
 * Each layer rule of `scripts/depcruise.config.ts` fails on the import it forbids
 * (`domain.md` §8: a rule enters only after proving it refuses). The tree is
 * written to a temp folder and cruised with the real config.
 */
const FILES: Readonly<Record<string, string>> = {
  'app/core/a.ts': "import '../models/m'\n",
  'app/models/m.ts': 'export const m = 1\n',
  'app/domain/x/x.entity.ts': "import '../../services/s/s.service'\n",
  'app/services/s/s.service.ts': "import '../../features/f/r/a/a.use-case'\n",
  'app/repositories/x/x.repository.ts': "import '../../services/s/s.service'\n",
  'app/policies/p.policy.ts': "import '../repositories/x/x.repository'\n",
  'app/exceptions/handler.ts': "import '../services/s/s.service'\n",
  'app/features/f/r/a/a.use-case.ts':
    "import '../../../../models/m'\nimport '../../../g/r/a/a.use-case'\n",
  'app/features/g/r/a/a.use-case.ts': 'export const g = 1\n',
  'app/features/_shared.ok.ts': 'export const ok = 1\n',
  'app/features/h/r/a/a.use-case.ts': "import '../../../_shared.ok'\n",
  'app/core/c1.ts': "import './c2'\nexport const c1 = 1\n",
  'app/core/c2.ts': "import './c1'\nexport const c2 = 1\n",
  'app/services/q/q.service.ts': "import 'bullmq'\n",
  'app/services/q/q.contract.ts': "import 'bullmq'\n",
  'tsconfig.json': '{ "compilerOptions": { "module": "nodenext" } }\n',
}

type Violation = { readonly rule: { readonly name: string } }

let root = ''
let violations: ReadonlyArray<Violation> = []

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'depcruise-'))
  for (const [path, content] of Object.entries(FILES)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), content)
  }
  const bin = join(process.cwd(), 'node_modules/.bin/depcruise')
  const config = join(process.cwd(), 'scripts/depcruise.config.ts')
  // Exit code = number of error violations: the failure carries the report.
  let stdout: string
  try {
    const result = await run(
      bin,
      ['app', '--config', config, '--output-type', 'json'],
      { cwd: root },
    )
    stdout = result.stdout
  } catch (error) {
    stdout = String(Reflect.get(Object(error), 'stdout') ?? '')
  }
  const parsed: unknown = JSON.parse(stdout)
  violations = Reflect.get(
    Object(Reflect.get(Object(parsed), 'summary')),
    'violations',
  )
}, 60_000)

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('scripts/depcruise.config.ts', () => {
  it.each([
    'core-imports-only-core',
    'domain-imports-only-core',
    'service-imports-only-core',
    'repository-imports-domain-models-core',
    'policy-imports-core-domain',
    'exceptions-import-only-core',
    'models-only-in-repositories',
    'feature-does-not-import-another-feature',
    'no-circular',
    'vendor-sdk-only-in-adapter',
  ])('%s refuses the import it forbids', (rule) => {
    expect(violations.map((violation) => violation.rule.name)).toContain(rule)
  })

  it('lets a feature import the root `_shared`', () => {
    const fromShared = violations.filter(
      (violation) =>
        violation.rule.name === 'feature-does-not-import-another-feature' &&
        JSON.stringify(violation).includes('_shared.ok'),
    )
    expect(fromShared).toEqual([])
  })

  it('lets only the adapter `<name>.service.ts` import the vendor SDK', () => {
    const froms = violations
      .filter(
        (violation) => violation.rule.name === 'vendor-sdk-only-in-adapter',
      )
      .map((violation) => Reflect.get(violation, 'from'))

    expect(froms).toEqual(['app/services/q/q.contract.ts'])
  })
})
