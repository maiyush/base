import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// Lints the probe as if it were existing app code and the validator module, so
// the real `eslint.config.js` applies.
const APP_PATH = 'src/lib/cn.ts'
const VALIDATOR_PATH = 'src/integrations/react-hook-form/form-schema.ts'

const OUTSIDE = [
  'date-fns',
  'date-fns/locale',
  'dayjs',
  'moment',
  'lucide-react',
  'react-icons/fa',
  '@tabler/icons-react',
  'zod',
  'zod/v4',
  'yup',
  'react-markdown',
  'remark-gfm',
  'rehype-raw',
  'marked',
  'markdown-it',
]

const probe = (modules: Array<string>): string =>
  modules.map((name, i) => `import * as m${i} from '${name}'`).join('\n') +
  `\nexport const all = [${modules.map((_, i) => `m${i}`).join(', ')}]\n`

async function restricted(
  modules: Array<string>,
  filePath: string,
): Promise<Array<string>> {
  const eslint = new ESLint()
  const [result] = await eslint.lintText(probe(modules), { filePath })
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === 'no-restricted-imports')
    .map((message) => message.message)
}

describe('one library per role (tooling.md §0.1)', () => {
  it('rejects every library outside the house, name and subpath', async () => {
    const messages = await restricted(OUTSIDE, APP_PATH)

    expect(messages).toHaveLength(OUTSIDE.length)
  }, 120_000)

  it('rejects the raw vine package in every file', async () => {
    const messages = await restricted(['@vinejs/vine'], APP_PATH)

    expect(messages).toHaveLength(1)
  }, 120_000)

  it('rejects zod and vine in the form schema module too: the configured z comes from the shared package', async () => {
    const messages = await restricted(
      ['@vinejs/vine', 'zod', 'date-fns'],
      VALIDATOR_PATH,
    )

    expect(messages).toHaveLength(3)
  }, 120_000)
})
