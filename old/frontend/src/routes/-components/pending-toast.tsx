import { useEffect } from 'react'

import { consumePendingToast } from '#/lib/pending-toast'

/**
 * Shows, after hydration, the toast the previous hard reload left
 * pending (`lib/pending-toast.ts`). Lives next to `<Toaster />` in the root.
 */
export function PendingToast(): null {
  useEffect(() => {
    consumePendingToast()
  }, [])

  return null
}
