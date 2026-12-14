import { HashIcon, UsersIcon } from '@phosphor-icons/react'
import type { UseFormReturn } from 'react-hook-form'

import {
  FieldGroupMultiSelect,
  FieldText,
  FieldTextarea,
} from '#/components/common/dynamic-table'
import type { FormMode } from '#/components/common/form-shell/form-shell-context'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { resolveGroupName } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserGroupCreateValidator,
  Infer,
} from '@lowcodejs/shared'

import { FieldPermissionChecklist } from './field-permission-checklist'

export type GroupFormType = Infer<typeof AdministratorUserGroupCreateValidator>

export const groupFormDefaultValues: GroupFormType = {
  name: '',
  description: '',
  permissions: [],
  encompasses: [],
}

/** Back to the listing: the form back button and the exit after deletion. */
export const GROUPS_BACK = {
  to: '/groups',
  search: { page: 1, perPage: 50 },
} as const

/** The form fields, so `applyHTTPErrorToForm` knows what a field is. */
export const GROUP_FORM_FIELDS = [
  'name',
  'description',
  'permissions',
  'encompasses',
] as const

export function GroupFieldsCreate({
  form,
  isPending,
}: {
  readonly form: UseFormReturn<GroupFormType>
  readonly isPending: boolean
}): React.JSX.Element {
  return (
    <section
      data-testid="group-create-form-fields"
      className="flex flex-col gap-6 p-3 sm:p-2"
    >
      <FieldSet className="gap-4">
        <FieldLegend>{m.groups_form_fields_identification()}</FieldLegend>
        <FieldGroup className="gap-4">
          <GroupNameField
            form={form}
            disabled={isPending}
          />
          <GroupDescriptionField
            form={form}
            disabled={isPending}
          />
        </FieldGroup>
      </FieldSet>

      <GroupAccessFields
        form={form}
        disabled={isPending}
      />
    </section>
  )
}

/** The group name, the same on create and edit. */
export function GroupNameField({
  form,
  disabled,
}: {
  readonly form: UseFormReturn<GroupFormType>
  readonly disabled: boolean
}): React.JSX.Element {
  return (
    <AppField
      name="name"
      control={form.control}
    >
      <FieldText
        label={m.common_name()}
        placeholder={m.groups_form_fields_type_group_name()}
        required
        disabled={disabled}
        icon={<UsersIcon />}
      />
    </AppField>
  )
}

/** The group description, the same on create and edit. */
export function GroupDescriptionField({
  form,
  disabled,
}: {
  readonly form: UseFormReturn<GroupFormType>
  readonly disabled: boolean
}): React.JSX.Element {
  return (
    <AppField
      name="description"
      control={form.control}
    >
      <FieldTextarea
        label={m.common_description()}
        placeholder={m.groups_form_fields_group_description()}
        disabled={disabled}
        rows={3}
      />
    </AppField>
  )
}

/**
 * The "Acesso" block (permissions and included groups), the same on create and
 * edit; editing removes the group itself from the included list.
 */
export function GroupAccessFields({
  form,
  disabled,
  excludeId,
}: {
  readonly form: UseFormReturn<GroupFormType>
  readonly disabled: boolean
  readonly excludeId?: string
}): React.JSX.Element {
  return (
    <FieldSet className="gap-4">
      <FieldLegend>{m.groups_form_fields_access()}</FieldLegend>
      <FieldDescription>
        {m.groups_form_fields_what_group_members_do_which()}
      </FieldDescription>
      <FieldGroup className="gap-4">
        <AppField
          name="permissions"
          control={form.control}
        >
          <FieldPermissionChecklist
            label={m.groups_form_fields_permissions()}
            disabled={disabled}
            required
          />
        </AppField>

        <AppField
          name="encompasses"
          control={form.control}
        >
          <FieldGroupMultiSelect
            label={m.groups_form_fields_encompassed_groups()}
            placeholder={m.groups_form_fields_select_groups_one_encompasses()}
            disabled={disabled}
            excludeId={excludeId}
            excludeSystem
          />
        </AppField>
      </FieldGroup>
    </FieldSet>
  )
}

export function GroupFieldsUpdate({
  form,
  isPending,
  mode,
  slug,
  groupId,
}: {
  readonly form: UseFormReturn<GroupFormType>
  readonly isPending: boolean
  readonly mode: FormMode
  readonly slug: string
  readonly groupId: string
}): React.JSX.Element {
  const isDisabled = mode === 'show' || isPending

  return (
    <section
      data-testid="group-update-form-fields"
      className="flex flex-col gap-6 p-3 sm:p-2"
    >
      <FieldSet className="gap-4">
        <FieldLegend>{m.groups_form_fields_identification()}</FieldLegend>
        <FieldGroup className="gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <GroupNameField
              form={form}
              disabled={isDisabled}
            />

            <Field>
              <FieldLabel htmlFor="group-slug">
                {m.groups_form_fields_slug_identifier()}
              </FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="group-slug"
                  data-testid="group-slug-input"
                  disabled
                  type="text"
                  value={resolveGroupName({ slug, name: slug })}
                  readOnly
                  className="bg-muted"
                />
                <InputGroupAddon>
                  <HashIcon />
                </InputGroupAddon>
              </InputGroup>
            </Field>
          </div>

          <GroupDescriptionField
            form={form}
            disabled={isDisabled}
          />
        </FieldGroup>
      </FieldSet>

      <GroupAccessFields
        form={form}
        disabled={isDisabled}
        excludeId={groupId}
      />
    </section>
  )
}
