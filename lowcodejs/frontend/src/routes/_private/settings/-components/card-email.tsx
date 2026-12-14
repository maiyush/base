import { EnvelopeIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldGroup, FieldLegend, FieldSet } from '#/components/ui/field'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { secretPlaceholder } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsNumberField, SettingsTextField } from './settings-text-field'
import { TestConnectionButton } from './test-connection-button'

export function EmailCard({
  form,
  isDisabled,
  settingData,
  footer,
}: SettingsCardProps): React.JSX.Element {
  const configured = settingData?.SECRETS_CONFIGURED

  return (
    <SettingsCard
      icon={EnvelopeIcon}
      title={m.settings_card_email_email_server()}
      description={m.settings_card_email_configure_email_server_notifications()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <FieldSet className="gap-4">
          <FieldLegend variant="label">
            {m.settings_card_email_server()}
          </FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <SettingsTextField
              control={form.control}
              name="EMAIL_PROVIDER_HOST"
              label={m.settings_card_email_smtp_server()}
              placeholder="smtp.gmail.com"
              testId="settings-smtp-host-input"
              disabled={isDisabled}
            />

            <SettingsNumberField
              control={form.control}
              name="EMAIL_PROVIDER_PORT"
              label={m.settings_card_email_smtp_port()}
              placeholder="587"
              testId="settings-smtp-port-input"
              disabled={isDisabled}
              format={{ useGrouping: false }}
            />
          </div>
        </FieldSet>
        <FieldSet className="gap-4">
          <FieldLegend variant="label">
            {m.settings_card_email_authentication()}
          </FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <SettingsTextField
              control={form.control}
              name="EMAIL_PROVIDER_USER"
              label={m.settings_card_email_email_user()}
              placeholder="user@example.com"
              testId="settings-email-user-input"
              disabled={isDisabled}
            />

            <SettingsTextField
              control={form.control}
              name="EMAIL_PROVIDER_PASSWORD"
              label={m.settings_card_email_email_password()}
              description={m.settings_card_email_password_api_key_email_authentication()}
              placeholder={secretPlaceholder(
                configured?.EMAIL_PROVIDER_PASSWORD,
                '••••••••',
              )}
              testId="settings-email-password-input"
              disabled={isDisabled}
              toggleLabel={m.common_toggle_password()}
              toggleTestId="settings-email-password-toggle-btn"
            />
          </div>
        </FieldSet>
        <SettingsTextField
          control={form.control}
          name="EMAIL_PROVIDER_FROM"
          label={m.settings_card_email_sender_mail()}
          description={m.settings_card_email_used_sender_emails_required_when()}
          placeholder="noreply@exemplo.com"
          testId="settings-email-from-input"
          disabled={isDisabled}
        />
        <TestConnectionButton
          target="email"
          disabled={isDisabled}
        />
      </FieldGroup>
    </SettingsCard>
  )
}
