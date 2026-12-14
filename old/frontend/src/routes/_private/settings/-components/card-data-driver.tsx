import { DatabaseIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Badge } from '#/components/ui/badge'
import { DATA_DRIVER_LABELS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { DataDriver } from '@lowcodejs/shared'

import { SettingsCard } from './settings-editable-card'

type DataDriverCardProps = {
  readonly driver: DataDriver | null | undefined
}

/**
 * The data tables database: read only, in both screen modes. The choice
 * belongs to the Setup Wizard `database` step and does not change afterwards — there is no migration
 * from one database to the other, and `PUT /setting` discards the field.
 */
export function DataDriverCard({
  driver,
}: DataDriverCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={DatabaseIcon}
      title={m.settings_card_data_driver_data_tables_database()}
      description={m.settings_card_data_driver_where_tables_created_platform_stored()}
    >
      <DescriptionList>
        <DescriptionItem label={m.settings_card_data_driver_database()}>
          {driver && (
            <Badge
              variant="secondary"
              data-testid="settings-data-driver"
            >
              {DATA_DRIVER_LABELS[driver]}
            </Badge>
          )}
          {!driver && (
            <span className="text-muted-foreground">
              {m.settings_card_data_driver_not_configured()}
            </span>
          )}
        </DescriptionItem>
      </DescriptionList>
    </SettingsCard>
  )
}
