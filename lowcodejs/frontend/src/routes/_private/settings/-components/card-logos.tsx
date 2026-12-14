import { ImageIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldGroup, FieldLegend, FieldSet } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'

import { ImageField } from './image-field'
import type { SettingFormField, SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'

type LogoSlot = {
  readonly file: Extract<SettingFormField, `logo${string}File`>
  readonly url: Extract<SettingFormField, `LOGO_${string}_URL`>
  readonly title: () => string
  readonly placeholder: () => string
  readonly staticName: string
}

const LOGO_GROUPS: ReadonlyArray<{
  readonly tone: 'light' | 'dark'
  readonly legend: () => string
  readonly slots: ReadonlyArray<LogoSlot>
}> = [
  {
    tone: 'light',
    legend: m.settings_card_logos_light_theme,
    slots: [
      {
        file: 'logoSmallFile',
        url: 'LOGO_SMALL_URL',
        title: m.settings_card_logos_small,
        placeholder: m.settings_card_logos_small_placeholder,
        staticName: 'logo-small',
      },
      {
        file: 'logoLargeFile',
        url: 'LOGO_LARGE_URL',
        title: m.settings_card_logos_large,
        placeholder: m.settings_card_logos_large_placeholder,
        staticName: 'logo-large',
      },
    ],
  },
  {
    tone: 'dark',
    legend: m.settings_card_logos_dark_theme,
    slots: [
      {
        file: 'logoSmallDarkFile',
        url: 'LOGO_SMALL_DARK_URL',
        title: m.settings_card_logos_small_dark,
        placeholder: m.settings_card_logos_small_dark_placeholder,
        staticName: 'logo-small-dark',
      },
      {
        file: 'logoLargeDarkFile',
        url: 'LOGO_LARGE_DARK_URL',
        title: m.settings_card_logos_large_dark,
        placeholder: m.settings_card_logos_large_dark_placeholder,
        staticName: 'logo-large-dark',
      },
    ],
  },
]

export function LogosCard({
  form,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={ImageIcon}
      title={m.settings_card_logos_system_logos()}
      description={m.settings_card_logos_configure_logos_shown_system()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        {LOGO_GROUPS.map((group) => (
          <FieldSet
            key={group.tone}
            className="gap-4"
          >
            <FieldLegend variant="label">{group.legend()}</FieldLegend>
            <div className="grid gap-4 sm:grid-cols-2">
              {group.slots.map((slot) => (
                <AppField
                  key={slot.file}
                  name={slot.file}
                  control={form.control}
                >
                  <ImageField
                    label={slot.title()}
                    placeholder={slot.placeholder()}
                    staticName={slot.staticName}
                    onUploaded={(storage) => {
                      form.setValue(slot.url, storage.url)
                    }}
                  />
                </AppField>
              ))}
            </div>
          </FieldSet>
        ))}
      </FieldGroup>
    </SettingsCard>
  )
}
