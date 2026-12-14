import { CheckCircleIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import type * as React from 'react'

import { buttonVariants } from '#/components/ui/button'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'

export function SignUpSuccessPage(): React.JSX.Element {
  return (
    <div
      data-testid="sign-up-success-page"
      className="flex flex-col items-center gap-6 text-center"
    >
      {/* The plain success icon: the gradient disc with a ring and a "pop"
          was decoration (`_standards/frontend.md` §10.8). */}
      <CheckCircleIcon className="size-12 text-success" />

      <div className="flex flex-col gap-2">
        <h1 className="heading-subsection">
          {m.auth_sign_up_success_sign_up_received()}
        </h1>
        <p className="text-muted-foreground text-balance">
          {m.auth_sign_up_success_if_email_did_not_have()}
        </p>
      </div>

      <Link
        to="/"
        replace
        className={cn(
          buttonVariants({
            className: 'w-full',
          }),
        )}
        data-slot="button"
        data-testid="sign-up-success-start-btn"
      >
        {m.auth_sign_up_success_get_started()}
      </Link>
    </div>
  )
}
