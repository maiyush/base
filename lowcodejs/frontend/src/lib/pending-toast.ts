import { toast } from 'sonner'

import { shapeGuard } from './payload-guard'

/**
 * A success toast that survives a hard reload.
 *
 * Switching accounts and removing an account end in `window.location.assign`: the
 * new document wipes the previous one's `<Toaster />`, and the toast only stayed on screen
 * while `/workspaces` and the menu loaded. On a fast database it vanished before
 * being read (FE-094). Stored here, the next load is what shows it.
 *
 * Every read and write in `try`: blocked storage (private tab) only
 * loses the notice.
 */
type PendingToast = { title: string; description?: string }

const PENDING_TOAST_KEY = 'lowcodejs:pending-toast'

/** The stored value is outside data (another build, devtools): checked by shape. */
const isPendingToast = shapeGuard<PendingToast>({
  title: 'string',
  description: 'string?',
})

export function setPendingToast(pending: PendingToast): void {
  try {
    window.sessionStorage.setItem(PENDING_TOAST_KEY, JSON.stringify(pending))
  } catch {
    // Without storage, the reload goes on without the notice.
  }
}

function readPendingToast(): PendingToast | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_TOAST_KEY)
    window.sessionStorage.removeItem(PENDING_TOAST_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    if (!isPendingToast(parsed)) return null
    return parsed
  } catch {
    return null
  }
}

/** Shows (once) the toast left by the previous document. */
export function consumePendingToast(): void {
  const pending = readPendingToast()
  if (!pending) return

  toast.success(pending.title, { description: pending.description })
}
