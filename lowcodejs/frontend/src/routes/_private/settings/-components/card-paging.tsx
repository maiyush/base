import { FileTextIcon } from '@phosphor-icons/react'
import React from 'react'

import { PER_PAGE_OPTIONS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsSelectField } from './settings-text-field'

export function PagingCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={FileTextIcon}
      title={m.settings_card_paging_pagination()}
      description={m.settings_card_paging_configure_system_pagination_options()}
      footer={footer}
    >
      <SettingsSelectField
        control={form.control}
        name="PAGINATION_PER_PAGE"
        label={m.common_items_per_page()}
        description={m.settings_card_paging_default_number_items_shown_per()}
        placeholder={m.settings_card_paging_select()}
        testId="settings-pagination-select"
        disabled={isDisabled}
        items={PER_PAGE_OPTIONS}
      />
    </SettingsCard>
  )
}
