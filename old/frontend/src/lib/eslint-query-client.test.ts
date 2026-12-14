import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// Lints the probe as if it were an existing route, so the real
// `eslint.config.js` (and its type-aware parser) applies.
const PROBE_PATH = 'src/routes/_private/layout.tsx'

const PROBE = `
import { QueryClient } from '@tanstack/react-query'

const client = new QueryClient()
const options = { queryKey: ['probe'], queryFn: (): number => 1 }

export async function probe(): Promise<void> {
  await client.fetchQuery(options)
  await client.prefetchQuery(options)
  await client.ensureQueryData(options)
  await client.query(options)
}
`

describe('QueryClient lint rules', () => {
  it('rejects the deprecated imperative reads and keeps query()', async () => {
    const eslint = new ESLint()
    const [result] = await eslint.lintText(PROBE, { filePath: PROBE_PATH })
    const restricted = (result?.messages ?? []).filter(
      (message) => message.ruleId === 'no-restricted-properties',
    )

    expect(restricted).toHaveLength(3)
    expect(restricted.map((message) => message.line)).toEqual([8, 9, 10])
  }, 120_000)
})
