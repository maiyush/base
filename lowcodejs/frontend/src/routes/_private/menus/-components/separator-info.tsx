import { InfoIcon } from '@phosphor-icons/react'

import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { m } from '#/paraglide/messages.js'

export function SeparatorInfo(): React.JSX.Element {
  return (
    <Alert
      variant="info"
      data-testid="separator-info"
    >
      <InfoIcon />
      <AlertTitle>{m.menus_separator_info_separator_menu()}</AlertTitle>
      <AlertDescription>
        {m.menus_separator_info_menu_type_only_used_group()}
      </AlertDescription>
    </Alert>
  )
}
