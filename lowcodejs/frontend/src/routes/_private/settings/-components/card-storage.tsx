import { HardDriveIcon } from '@phosphor-icons/react'
import React from 'react'
import { useWatch } from 'react-hook-form'

import { FieldChoiceSwitch } from '#/components/common/dynamic-table'
import { FieldGroup, FieldLegend, FieldSet } from '#/components/ui/field'
import { Separator } from '#/components/ui/separator'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { secretPlaceholder } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsTextField } from './settings-text-field'
import { TestConnectionButton } from './test-connection-button'

export function StorageCard({
  form,
  isDisabled,
  settingData,
  footer,
}: SettingsCardProps): React.JSX.Element {
  const configured = settingData?.SECRETS_CONFIGURED
  const storageDriver = useWatch({
    control: form.control,
    name: 'STORAGE_DRIVER',
  })

  return (
    <SettingsCard
      icon={HardDriveIcon}
      title={m.settings_card_storage_storage()}
      description={m.settings_card_storage_configure_file_storage_driver()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="STORAGE_DRIVER"
          control={form.control}
        >
          <FieldChoiceSwitch
            testId="settings-storage-driver-switch"
            label={m.settings_card_storage_enable_s3()}
            description={m.settings_card_storage_turns_remote_storage_through_s3()}
            on="s3"
            off="local"
            disabled={isDisabled}
          />
        </AppField>

        {storageDriver === 's3' && (
          <>
            <Separator />
            <div className="flex flex-col gap-6">
              <FieldSet className="gap-4">
                <FieldLegend variant="label">
                  {m.settings_card_storage_s3_connection()}
                </FieldLegend>
                <SettingsTextField
                  control={form.control}
                  name="STORAGE_ENDPOINT"
                  label={m.settings_card_storage_endpoint()}
                  description={m.settings_card_storage_s3_endpoint_url_e_g()}
                  placeholder="https://s3.amazonaws.com"
                  testId="settings-storage-endpoint-input"
                  disabled={isDisabled}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <SettingsTextField
                    control={form.control}
                    name="STORAGE_REGION"
                    label={m.settings_card_storage_region()}
                    placeholder="us-east-1"
                    testId="settings-storage-region-input"
                    disabled={isDisabled}
                  />

                  <SettingsTextField
                    control={form.control}
                    name="STORAGE_BUCKET"
                    label={m.settings_card_storage_bucket()}
                    placeholder="my-bucket"
                    testId="settings-storage-bucket-input"
                    disabled={isDisabled}
                  />
                </div>
              </FieldSet>
              <FieldSet className="gap-4">
                <FieldLegend variant="label">
                  {m.settings_card_storage_credentials()}
                </FieldLegend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <SettingsTextField
                    control={form.control}
                    name="STORAGE_ACCESS_KEY"
                    label={m.settings_card_storage_access_key()}
                    placeholder={secretPlaceholder(
                      configured?.STORAGE_ACCESS_KEY,
                      m.settings_card_storage_access_key_placeholder(),
                    )}
                    testId="settings-storage-access-key-input"
                    disabled={isDisabled}
                    toggleLabel={m.settings_card_storage_show_hide_access_key()}
                    toggleTestId="settings-storage-access-key-toggle-btn"
                  />

                  <SettingsTextField
                    control={form.control}
                    name="STORAGE_SECRET_KEY"
                    label={m.settings_card_storage_secret_key()}
                    placeholder={secretPlaceholder(
                      configured?.STORAGE_SECRET_KEY,
                      m.settings_card_storage_secret_key_placeholder(),
                    )}
                    testId="settings-storage-secret-key-input"
                    disabled={isDisabled}
                    toggleLabel={m.settings_card_storage_show_hide_secret_key()}
                    toggleTestId="settings-storage-secret-key-toggle-btn"
                  />
                </div>
              </FieldSet>
            </div>
          </>
        )}
        <TestConnectionButton
          target="storage"
          disabled={isDisabled}
        />
      </FieldGroup>
    </SettingsCard>
  )
}
