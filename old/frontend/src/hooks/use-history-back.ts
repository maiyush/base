import { useRouter } from '@tanstack/react-router'

/**
 * The "back" of the history detail screens: `history.back()` and not
 * `navigate({ to })`, because the list carries filter, sort and page in the
 * search params, and a fixed target would throw all of it away on the way back.
 *
 * Direct entry (deep link, F5, new tab) has no history to undo, and
 * the screen only exists for that: without `fallback` the back button is dead.
 */
export function useHistoryBack(fallback: '/logs' | '/error-logs'): () => void {
  const router = useRouter()
  return (): void => {
    if (router.history.canGoBack()) {
      router.history.back()
      return
    }
    void router.navigate({ to: fallback })
  }
}
