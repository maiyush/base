/**
 * The app shell: header, sidebar, profile and their widgets.
 *
 * **A widget collection, not a compound.** The ten pieces share no
 * state at all — `Header` does not know about `Sidebar`, and `WorkspaceSwitcher` does not
 * know about `Profile`. A context here would be an empty provider, which is what
 * `compound-pattern` calls "unnecessary Context overhead". Whoever wants to
 * build the shell composes the pieces directly, and it is `_private/layout.tsx` that does
 * it.
 *
 * The barrel only exists to give the module an entry point.
 */
export { GlobalSearch } from './global-search'
export { Header } from './header'
export { LoginButton } from './login-button'
export { Logo } from './logo'
export { LOGOUT_COPY, type LogoutMode } from './logout-copy'
export { NotificationBell, NotificationTarget } from './notification-bell'
export { Profile } from './profile'
export { Sidebar } from './sidebar'
export { MAIN_CONTENT_ID, SkipLink } from './skip-link'
export { ThemeToggle } from './theme-toggle'
export { WorkspaceSwitcher } from './workspace-switcher'
