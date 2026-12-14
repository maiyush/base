import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The logout cleanup (workspace, what `localStorage` keeps from the account) ran
 * after the endpoint `await`: with it failing (access token already expired,
 * network down) nothing was cleaned, and everything stayed for the next account on this tab.
 */

const requestMock = vi.hoisted(() => vi.fn())
const writeWorkspaceCookie = vi.hoisted(() => vi.fn())
const clearAccountStore = vi.hoisted(() => vi.fn())

vi.mock('./http', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  request: requestMock,
}))
vi.mock('#/lib/workspace-cookie', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  writeWorkspaceCookie,
}))
vi.mock('#/lib/local-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  clearAccountStore,
}))

const { signOut } = await import('./mutations/user')

describe('sign-out > local cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('cleans up even when the endpoint fails', async () => {
    requestMock.mockRejectedValue(new Error('401'))

    await expect(signOut()).rejects.toThrow('401')

    expect(writeWorkspaceCookie).toHaveBeenCalledWith(null)
    expect(clearAccountStore).toHaveBeenCalled()
  })

  it('cleans up on the happy path too', async () => {
    requestMock.mockResolvedValue({ message: 'ok', activeAccountId: null })

    await signOut()

    expect(writeWorkspaceCookie).toHaveBeenCalledWith(null)
  })
})
