import { MoonIcon, SunIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { useTheme } from '#/hooks/use-theme'
import { m } from '#/paraglide/messages.js'

export function ThemeToggle(): React.JSX.Element {
  const { toggleTheme } = useTheme()

  return (
    <Button
      variant="outline"
      size="icon"
      onClick={toggleTheme}
      aria-label={m.layout_theme_toggle_toggle_theme()}
      title={m.layout_theme_toggle_toggle_theme()}
    >
      <SunIcon className="rotate-0 scale-100 transition motion-reduce:transition-none dark:-rotate-90 dark:scale-0" />
      <MoonIcon className="absolute rotate-90 scale-0 transition motion-reduce:transition-none dark:rotate-0 dark:scale-100" />
    </Button>
  )
}
