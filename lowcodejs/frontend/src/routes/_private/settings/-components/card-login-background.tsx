import { ImageIcon } from '@phosphor-icons/react'
import React from 'react'

import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'

import { ImageField } from './image-field'
import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'

export function LoginBackgroundCard({
  form,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={ImageIcon}
      title={m.settings_card_login_background_sign_background_image()}
      description={m.settings_card_login_background_image_shown_illustrative_half_sign()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <AppField
          name="loginBackgroundFile"
          control={form.control}
        >
          <ImageField
            label={m.settings_card_login_background_background_image()}
            placeholder={m.settings_card_login_background_drag_select_sign_background_image()}
            maxSize={8 * 1024 * 1024}
            staticName="login-background"
            onUploaded={(storage) => {
              form.setValue('LOGIN_BACKGROUND_URL', storage.url)
            }}
          />
        </AppField>
      </FieldGroup>
    </SettingsCard>
  )
}
