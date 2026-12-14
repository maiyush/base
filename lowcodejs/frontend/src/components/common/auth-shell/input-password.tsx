import { EyeClosedIcon, EyeIcon, LockKeyIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

type InputPasswordProps = Merge<
  Omit<React.ComponentProps<typeof InputGroupInput>, 'type'>,
  {
    /** What the button shows and hides: "senha", "confirmação de senha". */
    readonly subject: string
    readonly toggleTestId: string
  }
>

/**
 * The authentication and setup password field: lock in front and the
 * show/hide button at the end. It was the same block on sign-in, sign-up, reset
 * and the setup administrator.
 */
export function InputPassword({
  subject,
  toggleTestId,
  ...props
}: InputPasswordProps): React.JSX.Element {
  const [show, setShow] = React.useState(false)

  let type = 'password'
  if (show) type = 'text'

  let toggleLabel = m.kit_password_show({ subject })
  if (show) toggleLabel = m.kit_password_hide({ subject })

  return (
    <InputGroup>
      <InputGroupInput
        placeholder="••••••••"
        {...props}
        type={type}
      />
      <InputGroupAddon>
        <LockKeyIcon />
      </InputGroupAddon>
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          data-testid={toggleTestId}
          type="button"
          aria-label={toggleLabel}
          title={toggleLabel}
          size="icon-xs"
          className="cursor-pointer"
          onClick={() => setShow(!show)}
        >
          {!show && <EyeIcon />}
          {show && <EyeClosedIcon />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
