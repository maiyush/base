import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { FormProvider, useWatch } from 'react-hook-form'

import { TableFieldTypeSelect } from '#/components/common/dynamic-table'
import { FieldDescription, FieldLegend, FieldSet } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { FIELD_TYPE } from '#/lib/entity'
import {
  defaultFormatForFieldType,
  fieldCreateFormDefaultValues,
} from '#/lib/field-form-defaults'
import type { FieldFormValidator } from '#/lib/field-form-defaults'
import { normalizeFieldSlug, normalizeTypedSlug } from '#/lib/field-slug'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'

import {
  FieldIdentityInputs,
  FieldPermissionsFieldSet,
  FieldRequiredSwitches,
  FieldTypeConfigFieldSet,
} from './field-form-sections'

export { fieldCreateFormDefaultValues }

/**
 * The form shape lives in `lib/field-form-defaults.ts`, together
 * with the conditional rules per type — each one on its own field, with no `path`
 * pointing from outside. Here only the initial values and the field list stay.
 */
export type FieldCreateFormValues = Infer<typeof FieldFormValidator>

/** The form fields, so `applyHTTPErrorToForm` knows what a field is. */
export const FIELD_CREATE_FORM_FIELDS = [
  'name',
  'slug',
  'tip',
  'label',
  'type',
  'format',
  'validations',
  'defaultValue',
  'dropdown',
  'allowCustomDropdownOptions',
  'allowCreateRelationshipRecords',
  'fillWithCurrentUserWhenEmpty',
  'fillWithCurrentUserGroupsWhenEmpty',
  'relationship',
  'category',
  'multiple',
  'showInFilter',
  'showInParentList',
  'permissions',
  'required',
  'widthInForm',
  'widthInList',
  'visibleChipsLimit',
  'htmlContent',
] as const

/** The conditional fields reset when the field type changes. */
const CONDITIONAL_FIELD_NAMES = [
  'format',
  'defaultValue',
  'dropdown',
  'category',
  'relationship',
  'allowCustomDropdownOptions',
  'allowCreateRelationshipRecords',
  'visibleChipsLimit',
  'htmlContent',
] as const

export function FieldFieldsCreate({
  form,
  isPending,
  tableSlug,
  blockedTypes,
  isGroupField,
  defaultFieldType,
}: {
  readonly form: UseFormReturn<FieldCreateFormValues>
  readonly isPending: boolean
  readonly tableSlug: string
  readonly blockedTypes: Array<string>
  readonly isGroupField: boolean
  readonly defaultFieldType: string | undefined
}): React.JSX.Element {
  const fieldType = useWatch({ control: form.control, name: 'type' })
  // The slug follows the title while nobody touches it; the copy happens on the
  // title typing event, not in an effect that watches the value.
  const slugManuallyEdited = useRef(false)

  const currentTable = useQuery(tableQueryOptions(tableSlug))

  const isFieldGroup = fieldType === FIELD_TYPE.FIELD_GROUP
  const isReaction = fieldType === FIELD_TYPE.REACTION
  const isEvaluation = fieldType === FIELD_TYPE.EVALUATION

  // Reaction and evaluation have nothing to configure; only the listing switch of the
  // group child field, when that is the case.
  const hasTypeConfig = (!isReaction && !isEvaluation) || isGroupField

  return (
    <FormProvider {...form}>
      <section
        data-testid="field-create-form-fields"
        className="flex flex-col gap-6 p-2"
      >
        <FieldSet className="gap-4">
          <FieldLegend>
            {m.fields_field_fields_create_identification()}
          </FieldLegend>
          {/* The type comes first: it decides what the rest of the form asks for. It stays
              hidden when `field-type=FIELD_GROUP` comes in the URL. */}
          {defaultFieldType !== FIELD_TYPE.FIELD_GROUP && (
            <AppField
              name="type"
              control={form.control}
            >
              <TableFieldTypeSelect
                label={m.common_type()}
                placeholder={m.fields_field_fields_create_select_field_type()}
                disabled={isPending || Boolean(defaultFieldType)}
                blockedTypes={blockedTypes}
                required
                onTypeChange={(type) => {
                  // Clears the leftover errors of the conditional fields, which may have
                  // failed on the rule of a previous type.
                  form.clearErrors([...CONDITIONAL_FIELD_NAMES])

                  // Restores the default values of the conditional fields.
                  form.setValue('format', defaultFormatForFieldType(type))
                  form.setValue('defaultValue', '')
                  // The rules belong to the type: the short text "Maior ou menor que"
                  // stayed on the form when switching to Dropdown, and the API rejected the
                  // field (422 INVALID_FIELD_VALIDATION).
                  form.setValue('validations', [])
                  form.setValue('dropdown', [])
                  form.setValue('allowCustomDropdownOptions', false)
                  form.setValue('allowCreateRelationshipRecords', false)
                  form.setValue('visibleChipsLimit', null)
                  form.setValue('category', [])
                  form.setValue(
                    'relationship',
                    fieldCreateFormDefaultValues.relationship,
                  )
                  if (type === FIELD_TYPE.HTML_CONTENT) {
                    form.setValue('widthInForm', 100)
                  }

                  // `multiple` is also conditional on the type (`showMultiple`), so it
                  // goes into the same reset; without it a `true` from a previous type
                  // stayed on in the new one. USER_GROUP is the only one born checked:
                  // the field exists to "pick 1 or more". It is still a
                  // switch, whoever wants a single group turns it off.
                  form.setValue('multiple', type === FIELD_TYPE.USER_GROUP)
                }}
              />
            </AppField>
          )}

          {/* Informative text for a field group (manual selection) */}
          {isFieldGroup && defaultFieldType !== FIELD_TYPE.FIELD_GROUP && (
            <FieldDescription>
              {m.fields_field_fields_create_field_group_made_other_fields()}
            </FieldDescription>
          )}

          <FieldIdentityInputs
            disabled={isPending}
            slugDisabled={isPending}
            onNameChange={(value) => {
              if (slugManuallyEdited.current) return
              form.setValue('slug', normalizeFieldSlug(value))
            }}
            onSlugChange={(value) => {
              slugManuallyEdited.current = true
              return normalizeTypedSlug(value)
            }}
          />
        </FieldSet>

        {hasTypeConfig && (
          <FieldTypeConfigFieldSet
            isPending={isPending}
            disabled={isPending}
            lockAll={false}
            lockNonOptions={false}
            isEditing={false}
            tableSlug={tableSlug}
            currentTableName={currentTable.data?.name}
            beforeValidations={
              <FieldRequiredSwitches
                isGroupField={isGroupField}
                requiredDisabled={isPending}
                parentListDisabled={isPending}
              />
            }
          />
        )}

        {/* Field visibility by group (List / Form / Details) */}
        <FieldPermissionsFieldSet disabled={isPending} />
      </section>
    </FormProvider>
  )
}
