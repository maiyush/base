import { SignInIcon } from '@phosphor-icons/react'
import { Link, useLocation } from '@tanstack/react-router'
import React from 'react'

import { buttonVariants } from '#/components/ui/button'
import { m } from '#/paraglide/messages.js'

export function LoginButton(): React.JSX.Element {
  // Whoever signs in from a screen (table, record) goes back to it.
  const { href } = useLocation()

  // A link that looks like a button, not a `Button` with `render`: Base UI puts
  // `role="button"` on the `<a>`, and the screen reader announced a button for what
  // navigates.
  return (
    <Link
      to="/"
      search={{ redirect: href }}
      data-slot="login-button"
      data-testid="login-btn"
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
    >
      <SignInIcon data-icon="inline-start" />
      {m.common_sign_in()}
    </Link>
  )
}
