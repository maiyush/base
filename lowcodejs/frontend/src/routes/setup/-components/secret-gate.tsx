import { KeyIcon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import React, { useState, useTransition } from 'react'

import { SubmitButton } from '#/components/common/submit-button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { writeSetupSecret } from '#/lib/setup-secret'
import { m } from '#/paraglide/messages.js'

import { confirmSetupSecret } from '../-secret-check'

type SecretGateProps = {
  readonly onUnlock: () => void
}

/**
 * Installation wizard gate.
 *
 * The wizard runs without a session, so the server protects the seven
 * `/setup/step/*` routes with a secret it prints in the startup log. Without this
 * screen the wizard cannot be completed through the interface: the requests go out without the
 * header and come back 403.
 */
export function SecretGate({ onUnlock }: SecretGateProps): React.JSX.Element {
  const [secret, setSecret] = useState('')
  const [rejected, setRejected] = useState(false)
  let describedBy: string | undefined
  if (rejected) describedBy = 'setup-secret-error'
  const queryClient = useQueryClient()
  // The check is in flight: the button locks, so a second click or Enter does
  // not check again (_standards/frontend.md §4, pending by `isPending`).
  const [isPending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (isPending || !secret.trim()) return

    // No surrounding spaces: pasting the secret from the log usually brings one, and the
    // backend compares the exact value.
    writeSetupSecret(secret.trim())

    startTransition(async () => {
      // The server tells the right secret from the wrong one; only the right one opens the wizard.
      if (!(await confirmSetupSecret(queryClient))) {
        setRejected(true)
        return
      }
      onUnlock()
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.setup_secret_gate_installation_secret()}</CardTitle>
        <CardDescription>
          {m.setup_secret_gate_installation_has_no_account_yet()}{' '}
          <code>[Setup] Segredo de bootstrap desta execucao:</code>{' '}
          {m.setup_secret_gate_paste_value_here()}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={submit}>
          <FieldGroup className="gap-4">
            <Field data-invalid={rejected}>
              <FieldLabel htmlFor="setup-secret">
                {m.setup_secret_gate_secret()}
              </FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="setup-secret"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={m.setup_secret_gate_paste_secret_log()}
                  value={secret}
                  aria-invalid={rejected}
                  aria-describedby={describedBy}
                  onChange={(event) => {
                    setSecret(event.target.value)
                    setRejected(false)
                  }}
                />
                <InputGroupAddon>
                  <KeyIcon />
                </InputGroupAddon>
              </InputGroup>
              {rejected && (
                <FieldError id="setup-secret-error">
                  {m.setup_secret_gate_server_rejected_secret_check_log()}
                </FieldError>
              )}
            </Field>

            <SubmitButton
              pending={isPending}
              disabled={!secret.trim()}
            >
              {m.setup_secret_gate_continue()}
            </SubmitButton>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
