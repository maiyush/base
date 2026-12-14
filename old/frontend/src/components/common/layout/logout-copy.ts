import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { m } from '#/paraglide/messages.js'

export type LogoutMode = 'current' | 'all'

/**
 * The sign-out confirmation text, in a single place.
 *
 * The sidebar footer and the profile menu open the same alert, and with the copy
 * written in each file the two had already diverged: one promised to go back to the sign-in
 * screen, the other did not say what happens to the other connected accounts.
 *
 * The title ends with `?` and names the action, which is the alert-dialog docs rule
 * (`_doc-lib/shadcn.md`): "Remover o team Acme?", never "Tem certeza?".
 */
export const LOGOUT_COPY = {
  current: {
    get title(): string {
      return m.layout_logout_current_title()
    },
    get description(): string {
      return m.layout_logout_current_description()
    },
    get confirmLabel(): string {
      return m.layout_logout_current_confirm()
    },
  },
  all: {
    get title(): string {
      return m.layout_logout_all_title()
    },
    get description(): string {
      return m.layout_logout_all_description()
    },
    get confirmLabel(): string {
      return m.layout_logout_all_confirm()
    },
  },
} satisfies Record<
  LogoutMode,
  { title: string; description: string; confirmLabel: string }
>

/**
 * The confirmation description. The other accounts are only mentioned when they exist:
 * with a single account, "as outras continuam ativas" promised what is not there.
 */
export function logoutDescription(
  mode: LogoutMode,
  accountCount: number,
): string {
  if (mode === 'current' && accountCount > 1) {
    return m.layout_logout_current_description_others()
  }
  return LOGOUT_COPY[mode].description
}

/**
 * The end of the logout that ends the session: clears the cache, notifies and goes back to sign-in.
 *
 * The whole cache belongs to the session that just left. Without clearing, the queries
 * still mounted refetch during navigation, get 401, the transport tries to
 * refresh, the refresh answers `MISSING_REFRESH_TOKEN` and the error goes up to the
 * error boundary — the user signed out and saw "Algo deu errado" instead of the sign-in
 * screen. It was the same block in the profile menu and the sidebar footer.
 */
export function leaveSession(client: QueryClient, goToLogin: () => void): void {
  client.clear()
  toast.success(m.layout_logout_copy_signed_out_successfully(), {
    description: m.layout_logout_copy_come_back_soon(),
  })
  goToLogin()
}
