import {
  CheckCircleIcon,
  InfoIcon,
  SpinnerIcon,
  WarningIcon,
  XCircleIcon,
} from '@phosphor-icons/react'
import { Toaster as Sonner } from 'sonner'
import type { ToasterProps } from 'sonner'

import { useTheme } from '#/hooks/use-theme'
import type { CSSVariables } from '#/lib/cn'

// casa: toast colors from the theme tokens through a typed `CSSVariables` (no `as`)
/**
 * Normal toast colors from the theme tokens (shadcn pattern): without them
 * Sonner uses its own palette and the toast clashes with the popover and dark mode. The
 * status ones follow `richColors`.
 */
const TOASTER_STYLE: CSSVariables = {
  '--normal-bg': 'var(--popover)',
  '--normal-text': 'var(--popover-foreground)',
  '--normal-border': 'var(--border)',
  '--border-radius': 'var(--radius)',
}

const Toaster = ({ ...props }: ToasterProps): React.JSX.Element => {
  // casa: the theme from the cookie, and `system` (Sonner follows
  // `prefers-color-scheme`) when none was chosen
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme ?? 'system'}
      // casa: `bottom-left`, `richColors` and `closeButton` (owner's decision, TASKS 2.23)
      // Bottom-left corner (owner's decision, 2.23): at the top right the
      // toast covered the header actions and the sheet tabs, and at the bottom
      // right it covered the sheet footer "Salvar".
      // https://sonner.emilkowal.ski/toaster (prop `position`)
      position="bottom-left"
      richColors
      closeButton
      className="toaster group"
      icons={{
        success: <CheckCircleIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <WarningIcon className="size-4" />,
        error: <XCircleIcon className="size-4" />,
        loading: (
          // casa: `motion-reduce` (frontend.md §10.5)
          <SpinnerIcon className="size-4 animate-spin motion-reduce:animate-none" />
        ),
      }}
      style={TOASTER_STYLE}
      {...props}
    />
  )
}

export { Toaster }
