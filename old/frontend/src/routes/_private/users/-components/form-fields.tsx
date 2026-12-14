import { UserIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { FormProvider } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import {
  FieldEmail,
  FieldGroupCombobox,
  FieldGroupMultiSelect,
  FieldPassword,
  FieldSwitch,
  FieldText,
} from '#/components/common/dynamic-table'
import type { FormMode } from '#/components/common/form-shell/form-shell-context'
import { SwitchCard } from '#/components/common/switch-card'
import { MetadataFieldSets } from '#/components/common/user-metadata'
import {
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { useWorkspaceSlug } from '#/hooks/use-workspace-slug'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { resolveGroupName } from '#/lib/labels'
import { metadataDefaults, userMetadataForm } from '#/lib/user-metadata'
import { m } from '#/paraglide/messages.js'
import {
  strongPassword,
  userCreateBody,
  userStatus,
  z,
} from '@lowcodejs/shared'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserShowResponse,
  Infer,
} from '@lowcodejs/shared'

/**
 * The create screen: the API body (`userCreateBody`), with the metadata as the
 * form holds it.
 */
export const UserCreateFormValidator = z.object({
  ...userCreateBody(),
  metadata: userMetadataForm(),
})

/**
 * The edit screen: the create fields, and two screen differences: a blank
 * password means "do not change", not "invalid password", and the status is
 * required. `.nullable().optional()` is what expresses "leave it as is".
 */
export const UserUpdateFormValidator = z.object({
  ...userCreateBody(),
  password: FormSchema.blankAsNull(strongPassword().nullable().optional()),
  status: userStatus(),
  metadata: userMetadataForm(),
})

// No `.default()` on `groups`: the initial value comes from `defaultValues`, and a
// default in the schema makes the input type diverge from the output one in `useForm`.
export type UserFormType = Infer<typeof UserCreateFormValidator>

/** The create initial values; the metadata is born empty, from the groups definition. */
export function userFormDefaultValues(
  metadataGroups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
): UserFormType {
  return {
    name: '',
    email: '',
    password: '',
    group: '',
    groups: [],
    metadata: metadataDefaults(metadataGroups, undefined),
  }
}

/** Back to the listing: the forms back button and the exit after deletion. */
export const USERS_BACK = {
  to: '/users',
  search: { page: 1, perPage: 50 },
} as const

export const USER_FORM_FIELDS = [
  'name',
  'email',
  'password',
  'group',
  'groups',
  'metadata',
] as const

export function UserFieldsCreate({
  form,
  isPending,
  metadataGroups,
}: {
  readonly form: UseFormReturn<UserFormType>
  readonly isPending: boolean
  readonly metadataGroups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
}): React.JSX.Element {
  // Inside a workspace the chosen group is the workspace one, and it is what
  // gives access here; the account stays REGISTERED only on the installation.
  const inWorkspace = Boolean(useWorkspaceSlug())
  let groupLabel = m.common_group()
  let groupDescription: string | undefined
  let groupsLabel = m.users_form_fields_additional_groups_optional()
  if (inWorkspace) {
    groupLabel = m.users_form_fields_workspace_group()
    groupDescription = m.users_form_fields_workspace_group_description()
    groupsLabel = m.users_form_fields_other_workspace_groups_optional()
  }

  return (
    <FormProvider {...form}>
      <section
        data-testid="user-create-form-fields"
        className="flex flex-col gap-6 p-3 sm:p-2"
      >
        <FieldSet className="gap-4">
          <FieldLegend>{m.users_form_fields_personal_data()}</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                label={m.common_name()}
                required
                placeholder={m.users_form_fields_type_full_name()}
                disabled={isPending}
                icon={<UserIcon />}
              />
            </AppField>

            <AppField
              name="email"
              control={form.control}
            >
              <FieldEmail
                label="E-mail"
                required
                placeholder="exemplo@email.com"
                disabled={isPending}
              />
            </AppField>
          </FieldGroup>
        </FieldSet>

        <FieldSet className="gap-4">
          <FieldLegend>{m.users_form_fields_access()}</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <AppField
              name="password"
              control={form.control}
            >
              <FieldPassword
                label={m.common_password()}
                autoComplete="new-password"
                required
                placeholder={m.users_form_fields_type_password()}
                disabled={isPending}
              />
            </AppField>

            <AppField
              name="group"
              control={form.control}
            >
              <FieldGroupCombobox
                label={groupLabel}
                description={groupDescription}
                placeholder={m.users_form_fields_select_group()}
                disabled={isPending}
                required
              />
            </AppField>
          </FieldGroup>

          <AppField
            name="groups"
            control={form.control}
          >
            <FieldGroupMultiSelect
              label={groupsLabel}
              placeholder={m.users_form_fields_select_additional_groups()}
              disabled={isPending}
            />
          </AppField>
        </FieldSet>
        <MetadataFieldSets
          groups={metadataGroups}
          disabled={isPending}
        />
      </section>
    </FormProvider>
  )
}

/**
 * The password is only required when the operator turns on "Alterar senha"; the schema does not
 * see that state, so the rule applies to a **filled** password: empty
 * means "do not touch", and the submit does not even send the field.
 */
export type UserUpdateFormValues = Infer<typeof UserUpdateFormValidator>

export const USER_UPDATE_FORM_FIELDS = [
  'name',
  'email',
  'password',
  'status',
  'group',
  'groups',
  'metadata',
] as const

/**
 * Account groups in read mode, for when the screen opens **inside a workspace**.
 *
 * `user.group`/`user.groups[]` are **installation** refs, and `PATCH /users`
 * discards them when there is an active workspace: the authority there comes from the membership, and
 * changing it has its own owner (`PATCH /workspaces/:id/members/:userId/groups`).
 *
 * The combobox was fed by `GET /user-group`, which returns the groups of the
 * **current plan** — the account ids were never in the list, so both
 * selects rendered empty even with the account having a group, and picking
 * any option answered 409 `WORKSPACE_MEMBER_GROUPS_READONLY`. Showing what
 * exists and pointing to the owner of the change is what the API actually allows.
 */
function AccountGroupsReadOnly({
  user,
}: {
  readonly user: AdministratorUserShowResponse
}): React.JSX.Element {
  // `groups` comes from the membership: it is what holds in this workspace. The
  // `group` is the account's, on the installation, and gives no access here.
  // Showing both together as "account groups" made the workspace group look
  // additional to REGISTERED.
  const workspaceGroups = (user.groups ?? []).filter(
    (group, index, all): group is AdministratorUserGroupShowResponse =>
      Boolean(group?._id) &&
      all.findIndex((other) => other?.slug === group?.slug) === index,
  )

  return (
    <div
      data-testid="user-account-groups-readonly"
      className="flex flex-col gap-1 rounded-lg border p-4"
    >
      <FieldTitle>{m.users_form_fields_account_groups()}</FieldTitle>

      {workspaceGroups.length > 0 && (
        <p className="text-sm">
          {workspaceGroups.map((group) => resolveGroupName(group)).join(', ')}
        </p>
      )}

      {workspaceGroups.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {m.users_form_fields_no_group()}
        </p>
      )}

      {user.group?._id && (
        <p className="text-sm text-muted-foreground">
          {m.users_form_fields_installation_group({
            group: resolveGroupName(user.group),
          })}
        </p>
      )}

      <p className="text-sm text-muted-foreground">
        {m.users_form_fields_account_group_belongs_installation_does()}{' '}
        <Link
          to="/workspaces"
          className="font-medium text-link underline underline-offset-4 hover:no-underline"
        >
          {m.users_form_fields_environments_members()}
        </Link>
        .
      </p>
    </div>
  )
}

export function UserFieldsUpdate({
  form,
  isPending,
  mode,
  allowPasswordChange,
  onAllowPasswordChangeChange,
  user,
  inWorkspace,
  metadataGroups,
}: {
  readonly form: UseFormReturn<UserUpdateFormValues>
  readonly isPending: boolean
  readonly mode: FormMode
  readonly allowPasswordChange: boolean
  readonly onAllowPasswordChangeChange: (value: boolean) => void
  readonly user: AdministratorUserShowResponse
  /** There is an active workspace: the account groups become read only. */
  readonly inWorkspace: boolean
  readonly metadataGroups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>
}): React.JSX.Element {
  const isDisabled = mode === 'show' || isPending

  return (
    <FormProvider {...form}>
      <section
        data-testid="user-update-form-fields"
        className="flex flex-col gap-6 p-3 sm:p-2"
      >
        <FieldSet className="gap-4">
          <FieldLegend>{m.users_form_fields_personal_data()}</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                label={m.common_name()}
                required
                placeholder={m.users_form_fields_type_full_name()}
                disabled={isDisabled}
                icon={<UserIcon />}
              />
            </AppField>

            <AppField
              name="email"
              control={form.control}
            >
              <FieldEmail
                label="E-mail"
                required
                placeholder="exemplo@email.com"
                disabled={isDisabled}
              />
            </AppField>
          </FieldGroup>
        </FieldSet>

        <FieldSet className="gap-4">
          <FieldLegend>{m.users_form_fields_access()}</FieldLegend>

          <SwitchCard
            id="user-change-password"
            data-testid="user-change-password-switch"
            title={m.users_form_fields_change_password()}
            description={m.users_form_fields_turn_option_update_users_password()}
            disabled={isDisabled}
            checked={allowPasswordChange}
            onCheckedChange={onAllowPasswordChangeChange}
          />

          {allowPasswordChange && (
            <AppField
              name="password"
              control={form.control}
            >
              <FieldPassword
                label={m.users_form_fields_new_password()}
                autoComplete="new-password"
                placeholder={m.users_form_fields_type_new_password()}
                disabled={isDisabled}
                required
              />
            </AppField>
          )}

          <AppField
            name="status"
            control={form.control}
          >
            <FieldSwitch
              label={m.users_form_fields_user_status()}
              description={m.users_form_fields_set_whether_user_active_inactive()}
              disabled={isDisabled}
            />
          </AppField>

          {inWorkspace && <AccountGroupsReadOnly user={user} />}

          {!inWorkspace && (
            <AppField
              name="group"
              control={form.control}
            >
              <FieldGroupCombobox
                label={m.common_group()}
                placeholder={m.users_form_fields_select_group()}
                disabled={isDisabled}
                required
              />
            </AppField>
          )}

          {!inWorkspace && (
            <AppField
              name="groups"
              control={form.control}
            >
              <FieldGroupMultiSelect
                label={m.users_form_fields_additional_groups_optional()}
                placeholder={m.users_form_fields_select_additional_groups()}
                disabled={isDisabled}
              />
            </AppField>
          )}
        </FieldSet>
        <MetadataFieldSets
          groups={metadataGroups}
          disabled={isDisabled}
        />
      </section>
    </FormProvider>
  )
}
