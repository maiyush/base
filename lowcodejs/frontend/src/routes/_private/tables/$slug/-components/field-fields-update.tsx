import type { UseFormReturn } from 'react-hook-form'
import { FormProvider, useWatch } from 'react-hook-form'

import {
  FieldBooleanSwitch,
  TableFieldTypeSelect,
} from '#/components/common/dynamic-table'
import { ExtensionSlot } from '#/components/common/extension-slot'
import type { FormMode } from '#/components/common/form-shell/form-shell-context'
import { FieldLegend, FieldSet } from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FIELD_TYPE } from '#/lib/entity'
import { fieldUpdateFormDefaultValues } from '#/lib/field-form-defaults'
import type { FieldUpdateFormValidator } from '#/lib/field-form-defaults'
import { normalizeTypedSlug } from '#/lib/field-slug'
import { NATIVE_FIELD_LABEL_DEFAULTS } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type {
  Infer,
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { FIELD_CREATE_FORM_FIELDS } from './field-fields-create'
import {
  FieldIdentityInputs,
  FieldLabelsAccordion,
  FieldPermissionsFieldSet,
  FieldRequiredSwitches,
  FieldTypeConfigFieldSet,
} from './field-form-sections'

export { fieldUpdateFormDefaultValues }

/**
 * No `.default()` on any field: with it the schema input type diverges
 * from the output one and `useForm` starts requiring the three generics. The initial value
 * comes from `defaultValues`.
 */
export type FieldUpdateFormValues = Infer<typeof FieldUpdateFormValidator>

/** The form fields, so `applyHTTPErrorToForm` knows what a field is. */
export const FIELD_UPDATE_FORM_FIELDS = [
  ...FIELD_CREATE_FORM_FIELDS,
  'trashed',
] as const

export function FieldFieldsUpdate({
  form,
  isPending,
  mode,
  tableSlug,
  table,
  targetField,
  isLocked,
  isNative,
  isGroupField,
}: {
  readonly form: UseFormReturn<FieldUpdateFormValues>
  readonly isPending: boolean
  readonly mode: FormMode
  readonly tableSlug: string
  readonly table: WorkspaceTableShowResponse | undefined
  readonly targetField: WorkspaceFieldShowResponse | undefined
  readonly isLocked: boolean
  readonly isNative: boolean
  readonly isGroupField: boolean
}): React.JSX.Element {
  const fieldType = useWatch({ control: form.control, name: 'type' })
  const isDropdown = fieldType === FIELD_TYPE.DROPDOWN
  const isFieldGroup = fieldType === FIELD_TYPE.FIELD_GROUP
  const isReaction = fieldType === FIELD_TYPE.REACTION
  const isEvaluation = fieldType === FIELD_TYPE.EVALUATION
  const isTrashed = useWatch({ control: form.control, name: 'trashed' })

  const isDisabled = mode === 'show' || isPending
  // Reaction and evaluation have nothing to configure besides what is in
  // "Situacao".
  const hasTypeConfig = !isReaction && !isEvaluation
  const lockAllControls = isLocked && !isDropdown
  const lockNonOptions = isLocked && isDropdown

  let slugDescription: string | undefined
  if (isGroupField) {
    slugDescription = m.fields_group_slug_locked()
  }

  // Native field: name/slug are fixed. We only allow customizing the display
  // label. The other controls stay hidden.
  if (isNative) {
    const nativePlaceholder =
      NATIVE_FIELD_LABEL_DEFAULTS[targetField?.slug ?? '']?.() ??
      targetField?.name ??
      ''
    return (
      <FormProvider {...form}>
        <section
          data-testid="field-update-form-fields"
          className="flex flex-col gap-4 p-3 sm:p-2"
        >
          <FieldLabelsAccordion
            placeholder={nativePlaceholder}
            disabled={isDisabled}
            defaultValue={['labels']}
          />
        </section>
      </FormProvider>
    )
  }

  return (
    <FormProvider {...form}>
      <section
        data-testid="field-update-form-fields"
        className="flex flex-col gap-6 p-3 sm:p-2"
      >
        <FieldSet className="gap-4">
          <FieldLegend>
            {m.fields_field_fields_update_identification()}
          </FieldLegend>
          <FieldIdentityInputs
            disabled={isDisabled || isLocked}
            slugDisabled={isDisabled || isLocked || isGroupField}
            slugDescription={slugDescription}
            onSlugChange={normalizeTypedSlug}
          />

          {!isFieldGroup && (
            <AppField
              name="type"
              control={form.control}
            >
              <TableFieldTypeSelect
                label={m.common_type()}
                placeholder={m.fields_field_fields_update_field_type()}
                disabled={true}
                blockedTypes={[]}
              />
            </AppField>
          )}
        </FieldSet>

        {hasTypeConfig && (
          <FieldTypeConfigFieldSet
            isPending={isPending}
            disabled={isDisabled}
            lockAll={lockAllControls}
            lockNonOptions={lockNonOptions}
            isEditing
            tableSlug={tableSlug}
            currentTableName={table?.name}
            renderRelationshipExtra={(
              relationshipTableSlug,
              relationshipFieldSlug,
            ) =>
              table &&
              targetField &&
              relationshipTableSlug &&
              relationshipFieldSlug &&
              !isGroupField && (
                <ExtensionSlot
                  id="table.field.relationship.config"
                  context={{
                    table,
                    tableSlug,
                    targetField,
                    targetFieldId: targetField._id,
                    targetFieldSlug: targetField.slug,
                    sourceTableSlug: relationshipTableSlug,
                    relationshipFieldSlug,
                    disabled: isPending || lockAllControls,
                    mode,
                  }}
                />
              )
            }
          />
        )}

        {/* Field visibility by group (List / Form / Details) */}
        <FieldPermissionsFieldSet disabled={isDisabled} />

        <FieldSet className="gap-4">
          <FieldLegend>{m.fields_field_fields_update_state()}</FieldLegend>
          <FieldRequiredSwitches
            isGroupField={isGroupField}
            requiredDisabled={isDisabled || lockNonOptions || isTrashed}
            parentListDisabled={isDisabled || isTrashed}
          />

          <AppField
            name="trashed"
            control={form.control}
          >
            <FieldBooleanSwitch
              label={m.common_move_to_trash()}
              description={m.fields_field_fields_update_move_field_trash()}
              disabled={isDisabled || isLocked}
              className="border-destructive/50"
            />
          </AppField>
        </FieldSet>
      </section>
    </FormProvider>
  )
}
