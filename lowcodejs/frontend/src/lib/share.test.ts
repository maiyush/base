import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { WORKSPACE_COOKIE } from '#/lib/workspace-cookie'

// `sonner` touches `document` when imported, and the spec swaps `document`.
vi.mock('sonner', () => ({
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
}))

// The first import of the module brings the Paraglide message catalog;
// under load it exceeded the 5 s of the first test.
beforeAll(async () => {
  await import('#/lib/share')
}, 30_000)

/**
 * The table share copied `/tables/<slug>` without the workspace prefix,
 * and whoever opened it outside fell on the installation with `TABLE_NOT_FOUND`.
 */
describe('shareUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('carries the /w/<workspace> prefix from the cookie', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://app.example' } })
    vi.stubGlobal('document', { cookie: `${WORKSPACE_COOKIE}=vendas` })
    const { shareUrl } = await import('#/lib/share')

    expect(shareUrl('/tables/clientes')).toBe(
      'https://app.example/w/vendas/tables/clientes',
    )
  })

  it('without an active workspace it stays unprefixed', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://app.example' } })
    vi.stubGlobal('document', { cookie: '' })
    const { shareUrl } = await import('#/lib/share')

    expect(shareUrl('/tables/clientes')).toBe(
      'https://app.example/tables/clientes',
    )
  })
})

describe('copyText', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('the success toast is `info` by default and `success` when requested', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    const { toast } = await import('sonner')
    const { copyText } = await import('#/lib/share')

    await copyText('a', { title: 'Link da tabela copiado' })
    await copyText('b', { title: 'Senha copiado', kind: 'success' })

    expect(vi.mocked(toast.info)).toHaveBeenCalledWith(
      'Link da tabela copiado',
      { description: undefined },
    )
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith('Senha copiado', {
      description: undefined,
    })
  })

  it('with the clipboard refused, offers the text in a prompt', async () => {
    const prompt = vi.fn()
    // The toast reads the text through `m.*()`, and Paraglide takes the language from the URL.
    vi.stubGlobal('window', {
      prompt,
      location: { href: 'https://app.example/tables/clientes' },
    })
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('negado')) },
    })
    const { toast } = await import('sonner')
    const { copyText } = await import('#/lib/share')

    await copyText('https://app.example/tables/clientes', {
      title: 'Link copiado',
    })

    const options = vi.mocked(toast.error).mock.calls[0]?.[1]
    const action = options?.action
    if (!action || typeof action !== 'object' || !('onClick' in action)) {
      throw new Error('sem acao no toast')
    }
    Reflect.apply(action.onClick, undefined, [])
    expect(prompt).toHaveBeenCalledWith(
      'Copie o texto abaixo (Ctrl+C):',
      'https://app.example/tables/clientes',
    )
  })
})
