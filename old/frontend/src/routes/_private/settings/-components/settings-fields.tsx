import React from 'react'

import { useWorkspaceSlug } from '#/hooks/use-workspace-slug'
import { m } from '#/paraglide/messages.js'
import type { AdministratorSettingShowResponse } from '@lowcodejs/shared'

import { AiAssistantCard } from './card-ai-assistant'
import { AuditLogCard } from './card-audit-log'
import { CloneTemplateCard } from './card-clone-template'
import { DataDriverCard } from './card-data-driver'
import { EmailCard } from './card-email'
import { GoogleDriveCard } from './card-google-drive'
import { LanguageCard } from './card-language'
import { LoginBackgroundCard } from './card-login-background'
import { LogosCard } from './card-logos'
import { PagingCard } from './card-paging'
import { RepositoryCard } from './card-repository'
import { StorageCard } from './card-storage'
import { SystemNameCard } from './card-system-name'
import { TemplateCard } from './card-template'
import { UploadCard } from './card-upload'
import { SettingsEditableCard } from './settings-editable-card'
import { SettingsSection, SettingsSectionsLayout } from './settings-sections'
import {
  AiAssistantView,
  AuditLogView,
  CloneTemplateView,
  EmailView,
  GoogleDriveView,
  LanguageView,
  LoginBackgroundView,
  LogosView,
  PagingView,
  RepositoryView,
  StorageView,
  SystemNameView,
  TemplateInstanceNotice,
  TemplateView,
  UploadView,
} from './settings-view'

/**
 * The settings screen cards, each with its own read and edit modes.
 *
 * This file only lines them up in the sections: read mode comes from `settings-view`,
 * edit mode from `card-*`, and the back and forth between them from
 * `SettingsEditableCard`.
 */
export function SettingsFields({
  settingData,
}: {
  readonly settingData: AdministratorSettingShowResponse
}): React.JSX.Element {
  // The theme is the installation's: inside a workspace the card does not show.
  const inWorkspace = Boolean(useWorkspaceSlug())

  return (
    <section
      data-testid="settings-view"
      className="flex flex-col gap-4 p-3 sm:p-2"
    >
      <SettingsSectionsLayout>
        <SettingsSection id="settings-geral">
          <SettingsEditableCard
            id="system-name"
            title={m.settings_fields_system_name()}
            view={(action) => (
              <SystemNameView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <SystemNameCard {...props} />}
          />
          <SettingsEditableCard
            id="language"
            title={m.settings_fields_system_language()}
            view={(action) => (
              <LanguageView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <LanguageCard {...props} />}
          />
          <SettingsEditableCard
            id="paging"
            title={m.settings_fields_pagination()}
            view={(action) => (
              <PagingView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <PagingCard {...props} />}
          />
          <SettingsEditableCard
            id="clone-template"
            title={m.settings_fields_table_templates()}
            view={(action) => (
              <CloneTemplateView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <CloneTemplateCard {...props} />}
          />
        </SettingsSection>
        <SettingsSection id="settings-aparencia">
          <SettingsEditableCard
            id="logos"
            title={m.settings_fields_system_logos()}
            view={(action) => (
              <LogosView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <LogosCard {...props} />}
          />
          <SettingsEditableCard
            id="login-background"
            title={m.settings_fields_sign_background_image()}
            view={(action) => (
              <LoginBackgroundView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <LoginBackgroundCard {...props} />}
          />
          {!inWorkspace && (
            <SettingsEditableCard
              id="template"
              title={m.settings_template_title()}
              view={(action) => (
                <TemplateView
                  data={settingData}
                  action={action}
                />
              )}
              edit={(props) => <TemplateCard {...props} />}
            />
          )}
          {inWorkspace && <TemplateInstanceNotice />}
        </SettingsSection>
        <SettingsSection id="settings-armazenamento">
          <SettingsEditableCard
            id="storage"
            title={m.settings_fields_storage()}
            view={(action) => (
              <StorageView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <StorageCard {...props} />}
          />
          <DataDriverCard driver={settingData.DATA_DRIVER} />
          <SettingsEditableCard
            id="upload"
            title={m.settings_fields_upload_settings()}
            view={(action) => (
              <UploadView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <UploadCard {...props} />}
          />
        </SettingsSection>
        <SettingsSection id="settings-integracoes">
          <SettingsEditableCard
            id="ai-assistant"
            title={m.settings_fields_ai_assistant()}
            view={(action) => (
              <AiAssistantView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <AiAssistantCard {...props} />}
          />
          <SettingsEditableCard
            id="repository"
            title={m.settings_fields_apps_repository()}
            view={(action) => (
              <RepositoryView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <RepositoryCard {...props} />}
          />
          <SettingsEditableCard
            id="google-drive"
            title={m.settings_fields_google_drive()}
            view={(action) => (
              <GoogleDriveView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <GoogleDriveCard {...props} />}
          />
          <SettingsEditableCard
            id="email"
            title={m.settings_fields_email_server()}
            view={(action) => (
              <EmailView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <EmailCard {...props} />}
          />
        </SettingsSection>
        <SettingsSection id="settings-seguranca">
          <SettingsEditableCard
            id="audit-log"
            title={m.settings_fields_action_history()}
            view={(action) => (
              <AuditLogView
                data={settingData}
                action={action}
              />
            )}
            edit={(props) => <AuditLogCard {...props} />}
          />
        </SettingsSection>
      </SettingsSectionsLayout>
    </section>
  )
}
