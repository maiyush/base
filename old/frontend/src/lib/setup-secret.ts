import { createIsomorphicFn } from '@tanstack/react-start'

/**
 * The bootstrap secret of the installation wizard.
 *
 * The wizard runs **without a session** (no account exists yet), so the server
 * protects the seven `/setup/step/*` routes with a secret it prints in the
 * startup log. Without it, the first visitor to find the URL becomes MASTER
 * of the installation; with it, one must have read the process log.
 *
 * It stays in `sessionStorage`, and not in a cookie or `localStorage`, for three reasons:
 * it is used once in the installation's life, it must not survive closing the
 * tab, and it does not need to travel in any request other than the wizard's own.
 */
const STORAGE_KEY = 'lcjs:setup-secret'

export const SETUP_SECRET_HEADER = 'X-Setup-Secret'

export const readSetupSecret = createIsomorphicFn()
  .client((): string | null => {
    try {
      return window.sessionStorage.getItem(STORAGE_KEY)
    } catch {
      // Private tab or blocked storage: the wizard asks for the secret again.
      return null
    }
  })
  .server((): string | null => null)

export const writeSetupSecret = createIsomorphicFn()
  .client((secret: string): void => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, secret.trim())
    } catch {
      // Without storage the operator resends at each step; not worth bringing the screen down.
    }
  })
  .server((): void => {})

export const clearSetupSecret = createIsomorphicFn()
  .client((): void => {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      // Nothing to do: it was no longer there.
    }
  })
  .server((): void => {})

/** Secret header, or empty when it has not been provided yet. */
export function setupSecretHeader(): Record<string, string> {
  const secret = readSetupSecret()
  if (!secret) return {}

  return { [SETUP_SECRET_HEADER]: secret }
}
