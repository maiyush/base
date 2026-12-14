import { TextTIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldGroup } from '#/components/ui/field'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsTextField } from './settings-text-field'

export function SystemNameCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={TextTIcon}
      title={m.settings_card_system_name_system_name_2()}
      description={m.settings_card_system_name_configure_name_shown_platform_title()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <SettingsTextField
          control={form.control}
          name="SYSTEM_NAME"
          label={m.settings_card_system_name_system_name()}
          placeholder="LowCodeJs"
          testId="settings-system-name-input"
          disabled={isDisabled}
        />

        <SettingsTextField
          control={form.control}
          name="SYSTEM_DESCRIPTION"
          label={m.settings_card_system_name_system_description()}
          placeholder={m.settings_card_system_name_official_platform()}
          testId="settings-system-description-input"
          disabled={isDisabled}
        />
      </FieldGroup>
    </SettingsCard>
  )
}
