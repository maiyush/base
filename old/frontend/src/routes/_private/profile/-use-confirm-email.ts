import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { useProfileConfirmEmailMutation } from '#/integrations/tanstack-query/mutations/user'
import { m } from '#/paraglide/messages.js'

/**
 * The link sent to the new mailbox lands on `/profile?confirm-email=<code>`: the code
 * goes to the API once, and the answer ends every session (the claim carries the
 * old address), so the exit is the same as after a password change: sign in again.
 * The ref keeps a second render (StrictMode) from spending the link twice.
 */
export function useConfirmEmail(): void {
  const { 'confirm-email': code } = useSearch({ from: '/_private/profile/' })
  const navigate = useNavigate()
  const client = useQueryClient()
  const asked = React.useRef<string | null>(null)

  const { mutate } = useProfileConfirmEmailMutation({
    onSuccess() {
      toast.success(m.profile_confirm_email_success())
      client.clear()
      void navigate({ to: '/', replace: true })
    },
    onError() {
      toast.error(m.profile_confirm_email_error())
      void navigate({ to: '/profile', search: {}, replace: true })
    },
  })

  React.useEffect(() => {
    if (!code || asked.current === code) return

    asked.current = code
    mutate({ code })
  }, [code, mutate])
}
