import { EnvelopeIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  FieldNumber,
  FieldSecret,
  FieldText,
} from '#/components/common/dynamic-table'
import { SubmitButton } from '#/components/common/submit-button'
import { Button } from '#/components/ui/button'
import { FieldGroup } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useSetupSubmitEmailMutation } from '#/integrations/tanstack-query/mutations/setting'
import { guardSubmit } from '#/lib/form-errors'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { SetupStepSubmitEmailValidator } from '@lowcodejs/shared'

import { SetupStepCard, useSetupStepForm } from './setup-step'

type EmailValues = Infer<typeof SetupStepSubmitEmailValidator>

const EMAIL_DEFAULTS: EmailValues = {
  EMAIL_PROVIDER_HOST: '',
  EMAIL_PROVIDER_PORT: null,
  EMAIL_PROVIDER_USER: '',
  EMAIL_PROVIDER_PASSWORD: '',
  EMAIL_PROVIDER_FROM: '',
}

export function SetupEmailPage(): React.JSX.Element {
  const { form, isPending, onSubmit, send } = useSetupStepForm({
    validator: SetupStepSubmitEmailValidator,
    defaults: EMAIL_DEFAULTS,
    fields: [
      'EMAIL_PROVIDER_HOST',
      'EMAIL_PROVIDER_PORT',
      'EMAIL_PROVIDER_USER',
      'EMAIL_PROVIDER_PASSWORD',
      'EMAIL_PROVIDER_FROM',
    ],
    mutation: useSetupSubmitEmailMutation,
    error: m.setup_email_error(),
    message: m.setup_email_success(),
    // Empty arrives as `null` from the resolver (`convertEmptyStringsToNull`): clears the
    // SMTP, like the previous `host || null`.
    payload: (values: EmailValues) => ({
      EMAIL_PROVIDER_HOST: values.EMAIL_PROVIDER_HOST ?? null,
      EMAIL_PROVIDER_PORT: values.EMAIL_PROVIDER_PORT ?? null,
      EMAIL_PROVIDER_USER: values.EMAIL_PROVIDER_USER ?? null,
      EMAIL_PROVIDER_PASSWORD: values.EMAIL_PROVIDER_PASSWORD ?? null,
      EMAIL_PROVIDER_FROM: values.EMAIL_PROVIDER_FROM ?? null,
    }),
  })

  return (
    <SetupStepCard
      icon={EnvelopeIcon}
      title={m.setup_email_email_settings()}
      description={m.setup_email_configure_smtp_server_optional_done()}
      onSubmit={guardSubmit(onSubmit)}
    >
      <FieldGroup className="gap-4">
        <FieldGroup className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <AppField
            name="EMAIL_PROVIDER_HOST"
            control={form.control}
          >
            <FieldText
              slot="setup-email-host"
              label={m.setup_email_smtp_host()}
              placeholder="smtp.exemplo.com"
            />
          </AppField>

          <AppField
            name="EMAIL_PROVIDER_PORT"
            control={form.control}
          >
            <FieldNumber
              label={m.setup_email_port()}
              placeholder="587"
              format={{ useGrouping: false }}
            />
          </AppField>
        </FieldGroup>

        <AppField
          name="EMAIL_PROVIDER_USER"
          control={form.control}
        >
          <FieldText
            slot="setup-email-user"
            label={m.common_user()}
            placeholder="usuario@exemplo.com"
          />
        </AppField>

        <AppField
          name="EMAIL_PROVIDER_PASSWORD"
          control={form.control}
        >
          <FieldSecret
            label={m.common_password()}
            placeholder="••••••••"
            toggleLabel={() => m.common_toggle_password()}
          />
        </AppField>

        <AppField
          name="EMAIL_PROVIDER_FROM"
          control={form.control}
        >
          <FieldText
            slot="setup-email-from"
            label={m.setup_email_sender()}
            placeholder="noreply@exemplo.com"
          />
        </AppField>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="ghost"
            className="flex-1"
            disabled={isPending}
            onClick={() => send({})}
          >
            {isPending && <Spinner data-icon="inline-start" />}
            {m.setup_email_skip()}
          </Button>
          <SubmitButton
            className="flex-1"
            pending={isPending}
          >
            {m.setup_email_save_finish()}
          </SubmitButton>
        </div>
      </FieldGroup>
    </SetupStepCard>
  )
}
