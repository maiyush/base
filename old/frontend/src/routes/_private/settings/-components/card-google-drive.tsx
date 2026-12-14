import { GoogleDriveLogoIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldBooleanSwitch } from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsTextField } from './settings-text-field'

export function GoogleDriveCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={GoogleDriveLogoIcon}
      title={m.settings_card_google_drive_title()}
      description={m.settings_card_google_drive_description()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="GOOGLE_DRIVE_ENABLED"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.settings_card_google_drive_enable()}
            description={m.settings_card_google_drive_enable_description()}
            disabled={isDisabled}
          />
        </AppField>

        <SettingsTextField
          control={form.control}
          name="GOOGLE_CLIENT_ID"
          label={m.settings_card_google_drive_client_id()}
          description={m.settings_card_google_drive_client_id_description()}
          placeholder="123456789-abc.apps.googleusercontent.com"
          testId="settings-google-client-id-input"
          disabled={isDisabled}
        />

        <SettingsTextField
          control={form.control}
          name="GOOGLE_API_KEY"
          label={m.settings_card_google_drive_api_key()}
          description={m.settings_card_google_drive_api_key_description()}
          placeholder="AIza..."
          testId="settings-google-api-key-input"
          disabled={isDisabled}
        />

        <SettingsTextField
          control={form.control}
          name="GOOGLE_APP_ID"
          label={m.settings_card_google_drive_app_id()}
          description={m.settings_card_google_drive_app_id_description()}
          placeholder="123456789012"
          testId="settings-google-app-id-input"
          disabled={isDisabled}
        />

        <p className="text-sm text-muted-foreground">
          {m.settings_card_google_drive_help()}
        </p>
      </FieldGroup>
    </SettingsCard>
  )
}
