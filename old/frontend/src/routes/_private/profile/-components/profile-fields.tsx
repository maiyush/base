import { UserIcon } from '@phosphor-icons/react'
import { FormProvider, useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import {
  FieldEmail,
  FieldPassword,
  FieldText,
} from '#/components/common/dynamic-table'
import type { FormMode } from '#/components/common/form-shell/form-shell-context'
import { SwitchCard } from '#/components/common/switch-card'
import { MetadataFieldSets } from '#/components/common/user-metadata'
import { Field, FieldGroup, FieldTitle } from '#/components/ui/field'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '#/components/ui/item'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { resolveGroupName } from '#/lib/labels'
import { metadataDefaults, userMetadataForm } from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'
import {
  confirmed,
  optionalField,
  profileUpdateBody,
  requiredWith,
  z,
} from '@lowcodejs/shared'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserShowResponse,
  Infer,
} from '@lowcodejs/shared'

const profileBody = profileUpdateBody()

/**
 * The profile screen: the API body (`profileUpdateBody`), which the screen
 * builds on submit with the switch's `allowPasswordChange`.
 *
 * `confirmPassword` only exists on screen, and the password rules apply to a
 * **filled** password: the empty input is absence (`optionalField`), which is
 * how "leave it as is" is expressed. `requiredWith` asks for the current
 * password only when the new one came, and `confirmed` compares both. The
 * message says "A nova senha" through the `newPassword.regex` key of the map.
 */
export const AccountProfileFormValidator = confirmed(
  requiredWith(
    z.object({
      name: profileBody.name,
      email: profileBody.email,
      currentPassword: optionalField(
        profileBody.currentPassword.unwrap().nullable(),
      ),
      newPassword: optionalField(profileBody.newPassword.unwrap().nullable()),
      confirmPassword: optionalField(FormSchema.text().nullable()),
      notificationsEnabled: z.boolean(),
      // Only the `selfEdit` fields go in; the rest comes from the stored value.
      metadata: userMetadataForm(),
    }),
    'newPassword',
    ['currentPassword'],
  ),
  'newPassword',
  'confirmPassword',
)

export type ProfileUpdateFormValues = Infer<typeof AccountProfileFormValidator>

/** The form values from the user: opening the edit and the post-save `reset`. */
export function profileToFormValues(
  user: Pick<
    AdministratorUserShowResponse,
    'name' | 'email' | 'notificationsEnabled' | 'metadata'
  >,
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
): ProfileUpdateFormValues {
  return {
    name: user.name,
    email: user.email,
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    notificationsEnabled: user.notificationsEnabled ?? true,
    metadata: metadataDefaults(groups, user.metadata),
  }
}

export const PROFILE_UPDATE_FORM_FIELDS = [
  'name',
  'email',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'notificationsEnabled',
  'metadata',
] as const

export function ProfileFields({
  form,
  isPending,
  mode,
  allowPasswordChange,
  onAllowPasswordChangeChange,
  groupData,
  currentEmail,
  metadataGroups,
}: {
  readonly form: UseFormReturn<ProfileUpdateFormValues>
  readonly isPending: boolean
  readonly mode: FormMode
  readonly allowPasswordChange: boolean
  readonly onAllowPasswordChangeChange: (value: boolean) => void
  readonly groupData: AdministratorUserGroupShowResponse | null
  /** The saved e-mail, to know whether the form one changed. */
  readonly currentEmail: string
  /** The metadata groups definition; the owner edits only the `selfEdit` ones. */
  readonly metadataGroups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
}): React.JSX.Element {
  const isDisabled = mode === 'show' || isPending
  const notificationsEnabled = useWatch({
    control: form.control,
    name: 'notificationsEnabled',
  })
  const email = useWatch({ control: form.control, name: 'email' })

  // Changing the e-mail is changing where the next recovery code goes — the
  // server requires the current password for that change, as it already did for the password one. Without
  // the field in sight here, the screen would only find out about the requirement through the 422.
  const emailChanged = email.trim() !== currentEmail.trim()
  const requiresCurrentPassword = allowPasswordChange || emailChanged

  return (
    <FormProvider {...form}>
      <FieldGroup
        data-testid="profile-update-form-fields"
        className="gap-4 p-3 sm:p-2"
      >
        <AppField
          name="name"
          control={form.control}
        >
          <FieldText
            label={m.common_name()}
            placeholder={m.profile_fields_type_full_name()}
            disabled={isDisabled}
            required
            icon={<UserIcon />}
          />
        </AppField>

        <AppField
          name="email"
          control={form.control}
        >
          <FieldEmail
            label="E-mail"
            placeholder="exemplo@email.com"
            disabled={isDisabled}
            required
          />
        </AppField>

        {groupData && (
          <Field className="gap-2">
            <FieldTitle>{m.common_group()}</FieldTitle>
            <Item variant="muted">
              <ItemContent>
                <ItemTitle>{resolveGroupName(groupData)}</ItemTitle>
                <ItemDescription>
                  {groupData.description ||
                    m.profile_fields_no_description_available()}
                </ItemDescription>
              </ItemContent>
            </Item>
          </Field>
        )}

        <SwitchCard
          id="profile-notifications-enabled"
          data-testid="profile-notifications-enabled-switch"
          title={m.profile_fields_visual_notifications()}
          description={m.profile_fields_shows_toast_when_get_notification()}
          disabled={isDisabled}
          checked={notificationsEnabled}
          onCheckedChange={(value) =>
            form.setValue('notificationsEnabled', value)
          }
        />

        <SwitchCard
          id="profile-change-password"
          data-testid="profile-change-password-switch"
          title={m.profile_fields_change_password()}
          description={m.profile_fields_turn_option_update_password()}
          disabled={isDisabled}
          checked={allowPasswordChange}
          onCheckedChange={onAllowPasswordChangeChange}
        />

        {requiresCurrentPassword && (
          <AppField
            name="currentPassword"
            control={form.control}
          >
            <FieldPassword
              label={m.profile_fields_current_password()}
              autoComplete="current-password"
              placeholder={m.profile_fields_type_current_password()}
              disabled={isDisabled}
              required
            />
          </AppField>
        )}

        {allowPasswordChange && (
          <>
            <AppField
              name="newPassword"
              control={form.control}
            >
              <FieldPassword
                label={m.profile_fields_new_password()}
                autoComplete="new-password"
                placeholder={m.profile_fields_type_new_password()}
                disabled={isDisabled}
                required
              />
            </AppField>

            <AppField
              name="confirmPassword"
              control={form.control}
            >
              <FieldPassword
                label={m.profile_fields_confirm_new_password_2()}
                autoComplete="new-password"
                placeholder={m.profile_fields_confirm_new_password()}
                disabled={isDisabled}
                required
              />
            </AppField>
          </>
        )}
        <MetadataFieldSets
          groups={metadataGroups}
          selfEditOnly
          disabled={isDisabled}
        />
      </FieldGroup>
    </FormProvider>
  )
}
