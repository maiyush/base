import { DatabaseIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldTableMultiSelect } from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'

export function CloneTemplateCard({
  form,
  isDisabled,
  settingData,
  footer,
}: SettingsCardProps): React.JSX.Element | null {
  // The card depends on the Setting already loaded; without it there is nothing to draw.
  if (!settingData) return null

  return (
    <SettingsCard
      icon={DatabaseIcon}
      title={m.settings_card_clone_template_table_templates()}
      description={m.settings_card_clone_template_set_table_templates_cloning()}
      footer={footer}
    >
      <FieldGroup>
        <AppField
          name="MODEL_CLONE_TABLES"
          control={form.control}
        >
          <FieldTableMultiSelect
            label={m.settings_card_clone_template_tables()}
            placeholder={m.settings_card_clone_template_select_tables()}
            disabled={isDisabled}
          />
        </AppField>
      </FieldGroup>
    </SettingsCard>
  )
}
