import { TranslateIcon } from '@phosphor-icons/react'
import React from 'react'

import { LOCALE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsSelectField } from './settings-text-field'

export function LanguageCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={TranslateIcon}
      title={m.settings_card_language_system_language()}
      description={m.settings_card_language_configure_default_language_application()}
      footer={footer}
    >
      <SettingsSelectField
        control={form.control}
        name="LOCALE"
        label={m.settings_card_language_default_language()}
        placeholder={m.settings_card_language_select_language()}
        testId="settings-locale-select"
        disabled={isDisabled}
        items={LOCALE_OPTIONS}
      />
    </SettingsCard>
  )
}
