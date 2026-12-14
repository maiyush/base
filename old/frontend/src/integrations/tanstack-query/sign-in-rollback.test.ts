import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Sign-in writes the cookies before reading `/profile` and `/workspaces`. With
 * one of the two failing, the screen said "did not sign in" and the session stayed up.
 */

const requestMock = vi.hoisted(() =>
  vi.fn<(path: string, init?: unknown) => Promise<unknown>>(),
)
const writeWorkspaceCookie = vi.hoisted(() => vi.fn())

vi.mock('./http', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  request: requestMock,
  // The workspace list comes out checked (`requestChecked`): the mock goes through
  // the same `requestMock` and applies the real guard.
  requestChecked: async (
    path: string,
    isValid: (body: unknown) => boolean,
    init?: unknown,
  ): Promise<unknown> => {
    const body: unknown = await requestMock(path, init)
    if (!isValid(body)) throw new Error('corpo fora da forma')
    return body
  },
}))
vi.mock('#/lib/workspace-cookie', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  writeWorkspaceCookie,
}))

const { signIn } = await import('./mutations/user')

const credenciais = { email: 'a@a.com', password: 'Senha@123' }

function chamadas(): Array<unknown> {
  return requestMock.mock.calls.map((call) => call[0])
}

describe('sign-in > failure after the cookies', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('undoes the session when /workspaces fails', async () => {
    requestMock.mockImplementation((path: string) => {
      if (path === '/workspaces') return Promise.reject(new Error('500'))
      return Promise.resolve({ _id: 'u1' })
    })

    await expect(signIn(credenciais)).rejects.toThrow('500')

    expect(chamadas()).toContain('/authentication/sign-out')
  })

  it('happy path does not call sign-out', async () => {
    requestMock.mockImplementation((path: string) => {
      if (path === '/workspaces') return Promise.resolve({ data: [] })
      return Promise.resolve({ _id: 'u1' })
    })

    const result = await signIn(credenciais)

    expect(chamadas()).not.toContain('/authentication/sign-out')
    // The screen seeds the workspaces into the cache with what sign-in already read (AUTH-04).
    expect(result).toEqual({ user: { _id: 'u1' }, workspaces: [] })
  })
})

describe('sign-in > order of reads', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('elects the workspace before reading the profile (GRP-01, MENU-06)', async () => {
    const order: Array<string> = []
    requestMock.mockImplementation((path: string) => {
      order.push(path)
      if (path === '/workspaces')
        return Promise.resolve({ data: [{ _id: 'w1', slug: 'alpha' }] })
      return Promise.resolve({ _id: 'u1' })
    })
    writeWorkspaceCookie.mockImplementation(() => order.push('cookie'))

    await signIn(credenciais)

    expect(order.indexOf('cookie')).toBeLessThan(order.indexOf('/profile'))
    expect(order.indexOf('/workspaces')).toBeLessThan(order.indexOf('cookie'))
  })
})
