import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// Lints the probe as if it were an existing component, so the real
// `eslint.config.js` (and its type-aware parser) applies.
const PROBE_PATH = 'src/components/common/layout/skip-link.tsx'

const PROBE = `
export function Probe(): React.JSX.Element {
  document.body.innerHTML = '<b>x</b>'
  document.body.insertAdjacentHTML('beforeend', '<i>y</i>')
  return <div dangerouslySetInnerHTML={{ __html: '<p>z</p>' }} />
}
`

describe('XSS lint rules', () => {
  it('rejects raw HTML sinks in app code', async () => {
    const eslint = new ESLint()
    const [result] = await eslint.lintText(PROBE, { filePath: PROBE_PATH })
    const rules = (result?.messages ?? []).map((message) => message.ruleId)

    expect(rules).toContain('react/no-danger')
    expect(
      rules.filter((rule) => rule === 'no-restricted-properties'),
    ).toHaveLength(2)
  }, 120_000)
})
