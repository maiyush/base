import { useRouter } from '@tanstack/react-router'
import type React from 'react'

import {
  EmptyState,
  EmptyStateAction,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from '#/components/common/empty-state'
import { LoginButton } from '#/components/common/layout'
import { m } from '#/paraglide/messages.js'

const RESTRICTED_CLASS =
  'from-muted/50 to-background h-full bg-linear-to-b from-30%'

export function AccessDenied({
  description = m.kit_access_denied_do_not_have_permission_access(),
}: {
  readonly description?: string
}): React.JSX.Element {
  const router = useRouter()

  return (
    <EmptyState
      reason="restricted"
      data-slot="access-denied"
      data-testid="access-denied-page"
      className={RESTRICTED_CLASS}
    >
      <EmptyStateTitle>{m.common_access_denied()}</EmptyStateTitle>
      <EmptyStateDescription>{description}</EmptyStateDescription>
      <EmptyStateActions>
        <EmptyStateAction
          variant="outline"
          onClick={() => {
            router.history.back()
          }}
        >
          {m.common_back()}
        </EmptyStateAction>
      </EmptyStateActions>
    </EmptyState>
  )
}

/**
 * No-access screen for those who can fix it by signing in: login only shows
 * for the visitor. Differs from `AccessDenied`, which offers "Voltar".
 */
export function RestrictedEmpty({
  title,
  description,
  isAuthenticated,
}: {
  readonly title: string
  readonly description: string
  readonly isAuthenticated: boolean
}): React.JSX.Element {
  return (
    <EmptyState
      reason="restricted"
      className={RESTRICTED_CLASS}
    >
      <EmptyStateTitle>{title}</EmptyStateTitle>
      <EmptyStateDescription>{description}</EmptyStateDescription>
      {!isAuthenticated && (
        <EmptyStateActions>
          <LoginButton />
        </EmptyStateActions>
      )}
    </EmptyState>
  )
}
