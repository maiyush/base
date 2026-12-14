import { useLocation } from '@tanstack/react-router'
import React from 'react'

import { SidebarTrigger } from '#/components/ui/sidebar'
import { useShortcutModifier } from '#/hooks/use-mobile'
import { useSession } from '#/hooks/use-session'

import { GlobalSearch } from './global-search'
import { InputSearch } from './input-search'
import { LoginButton } from './login-button'
import { NotificationBell } from './notification-bell'
import { Profile } from './profile'
import { ThemeToggle } from './theme-toggle'

type HeaderProps = {
  /** Path patterns (an exact path is `^\/path$`) where the search hides. */
  readonly routesWithoutSearchInput: ReadonlyArray<RegExp>
}

export function Header({
  routesWithoutSearchInput,
}: HeaderProps): React.JSX.Element {
  const location = useLocation()
  const user = useSession().user
  const shortcutModifier = useShortcutModifier()
  const isAuthenticated = Boolean(user)

  const showSearchInput = !routesWithoutSearchInput.some((route) =>
    route.test(location.pathname),
  )

  let authContent = <LoginButton />
  if (isAuthenticated) {
    authContent = <Profile />
  }

  return (
    <header
      data-slot="header"
      data-testid="app-header"
      className="w-full py-4 inline-flex gap-2 px-4 justify-center border-b"
    >
      <nav
        data-testid="header-nav"
        className="container max-w-full items-center inline-flex flex-wrap justify-between gap-x-4 gap-y-3 sm:min-h-8 sm:flex-nowrap"
      >
        {isAuthenticated && (
          <SidebarTrigger
            data-testid="sidebar-trigger-btn"
            className="cursor-pointer rounded-sm shadow-none"
            variant="outline"
            size="icon"
            shortcutModifier={shortcutModifier}
          />
        )}
        {/* On the phone the listing search goes down to its own line: between
            the sidebar trigger and the four icons it was ~40px wide. */}
        <div className="inline-flex flex-1 gap-2 items-center max-sm:order-last max-sm:basis-full max-sm:empty:hidden">
          {showSearchInput && <InputSearch />}
        </div>
        <div className="inline-flex gap-2 items-center">
          {/* The global search is the same on every screen; the one above only filters the
              screen listing, and disappears where there is no listing. */}
          {isAuthenticated && <GlobalSearch />}
          <ThemeToggle />
          {isAuthenticated && <NotificationBell />}
          {authContent}
        </div>
      </nav>
    </header>
  )
}
