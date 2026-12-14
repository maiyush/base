import { MagnifyingGlassMinusIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'

import {
  EmptyState,
  EmptyStateAction,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from '#/components/common/empty-state'
import { m } from '#/paraglide/messages.js'

/** The default `notFoundComponent` of the router and of each detail route. */
export function NotFoundPage(): React.JSX.Element {
  return (
    // The title is a level-1 heading so screen readers find the page title.
    // Not a `main`: the private layout already renders one (`SidebarInset`).
    <div
      data-slot="not-found-page"
      data-testid="route-not-found-page"
      className="min-h-page-state flex items-center justify-center px-4"
    >
      <EmptyState
        reason="no-match"
        icon={MagnifyingGlassMinusIcon}
      >
        <EmptyStateTitle
          role="heading"
          aria-level={1}
        >
          {m.common_not_found_title()}
        </EmptyStateTitle>
        <EmptyStateDescription>
          {m.common_not_found_description()}
        </EmptyStateDescription>
        <EmptyStateActions>
          <EmptyStateAction
            size="default"
            nativeButton={false}
            // `role={undefined}`: Base UI puts `role="button"` on a
            // non-native element, and a navigation was announced as a button
            // (`components/ui/pagination.tsx`, `_standards/frontend.md` §10.2).
            render={
              <Link
                role={undefined}
                to="/"
              />
            }
          >
            {m.common_back_home()}
          </EmptyStateAction>
        </EmptyStateActions>
      </EmptyState>
    </div>
  )
}
