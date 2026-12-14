import type { UseFormReturn } from 'react-hook-form'

import {
  FieldBooleanSwitch,
  FieldText,
  FieldTextarea,
} from '#/components/common/dynamic-table'
import { FieldGroup } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserMetadataGroupCreateValidator,
  AdministratorUserMetadataGroupShowResponse,
  Infer,
} from '@lowcodejs/shared'

export type MetadataGroupFormValues = Infer<
  typeof AdministratorUserMetadataGroupCreateValidator
>

/** Back to the list: the back button of the forms. */
export const USER_METADATA_GROUPS_BACK = {
  to: '/user-metadata-groups',
} as const

export const METADATA_GROUP_FORM_FIELDS = [
  'name',
  'description',
  'active',
] as const

export const metadataGroupFormDefaults: MetadataGroupFormValues = {
  name: '',
  description: '',
  active: true,
}

/** The edit form, from the stored group. */
export function metadataGroupToFormValues(
  group: AdministratorUserMetadataGroupShowResponse,
): MetadataGroupFormValues {
  return {
    name: group.name,
    description: group.description ?? '',
    active: group.active,
  }
}

export function MetadataGroupFields({
  form,
  isPending,
}: {
  readonly form: UseFormReturn<MetadataGroupFormValues>
  readonly isPending: boolean
}): React.JSX.Element {
  return (
    <section
      data-testid="metadata-group-form-fields"
      className="flex flex-col gap-6 p-3 sm:p-2"
    >
      <FieldGroup className="gap-4">
        <AppField
          name="name"
          control={form.control}
        >
          <FieldText
            label={m.user_metadata_group_form_name_label()}
            placeholder={m.user_metadata_group_form_name_placeholder()}
            disabled={isPending}
            required
          />
        </AppField>

        <AppField
          name="description"
          control={form.control}
        >
          <FieldTextarea
            label={m.common_description()}
            placeholder={m.user_metadata_group_form_description_placeholder()}
            disabled={isPending}
            rows={3}
          />
        </AppField>

        <AppField
          name="active"
          control={form.control}
        >
          <FieldBooleanSwitch
            label={m.user_metadata_group_form_active_label()}
            description={m.user_metadata_group_form_active_description()}
            disabled={isPending}
          />
        </AppField>
      </FieldGroup>
    </section>
  )
}
