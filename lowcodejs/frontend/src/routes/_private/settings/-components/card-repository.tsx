import { StorefrontIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldBooleanSwitch } from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { useActiveWorkspace } from '#/hooks/use-workspace-slug'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'

import {
  REPOSITORY_DEFAULT_URL,
  canPublishRepositoryCatalog,
} from './settings-constants'
import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsTextField } from './settings-text-field'

export function RepositoryCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  const { master } = usePlaneAccess()
  const workspace = useActiveWorkspace()
  const canPublishCatalog = canPublishRepositoryCatalog(master, workspace)

  return (
    <SettingsCard
      icon={StorefrontIcon}
      title={m.settings_card_repository_apps_repository()}
      description={m.settings_card_repository_where_ready_install_apps_come()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="REPOSITORY_ENABLED"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.settings_card_repository_enable_apps_repository()}
            description={m.settings_card_repository_shows_apps_catalog_allows_installing()}
            disabled={isDisabled}
          />
        </AppField>

        <SettingsTextField
          control={form.control}
          name="REPOSITORY_URL"
          label={m.settings_card_repository_repository_address()}
          description={m.settings_card_repository_installation_publishes_catalog()}
          placeholder={REPOSITORY_DEFAULT_URL}
          testId="settings-repository-url-input"
          disabled={isDisabled}
          type="url"
        />

        {canPublishCatalog && (
          <AppField
            name="REPOSITORY_CATALOG_PUBLISHED"
            control={form.control}
          >
            <FieldBooleanSwitch
              label={m.settings_card_repository_publish_catalog()}
              description={m.settings_card_repository_publish_catalog_description()}
              disabled={isDisabled}
            />
          </AppField>
        )}
      </FieldGroup>
    </SettingsCard>
  )
}
