import * as React from 'react'
import { FormProvider, useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'

import {
  FieldBooleanSwitch,
  FieldText,
  TableFieldCategoryTree,
  TableFieldDropdownOptions,
  TableFieldFormatSelect,
  TableFieldTypeSelect,
  TableFieldValidationsField,
} from '#/components/common/dynamic-table'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { FieldGroup, FieldLegend, FieldSet } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  useUserMetadataFieldCreateMutation,
  useUserMetadataFieldUpdateMutation,
} from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { defaultFormatForFieldType } from '#/lib/field-form-defaults'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataGroupShowResponse,
  Merge,
} from '@lowcodejs/shared'

import type { MetadataFieldFormValues } from './field-form'
import {
  BLOCKED_METADATA_TYPES,
  EXCLUDED_METADATA_RULES,
  METADATA_FIELD_FORM_FIELDS,
  UserMetadataFieldFormValidator,
  formatFieldType,
  metadataFieldCreateDefaults,
  metadataFieldCreatePayload,
  metadataFieldToFormValues,
  metadataFieldUpdatePayload,
} from './field-form'

type DialogTriggerProps = React.ComponentProps<typeof DialogTrigger>

type MetadataFieldCreateDialogProps = Merge<
  DialogTriggerProps,
  { readonly group: AdministratorUserMetadataGroupShowResponse }
>

type MetadataFieldEditDialogProps = Merge<
  DialogTriggerProps,
  {
    readonly group: AdministratorUserMetadataGroupShowResponse
    readonly field: AdministratorUserMetadataFieldShowResponse
  }
>

/** Create a field in the group: the trigger is the element the caller passes. */
export function MetadataFieldCreateDialog({
  ref,
  group,
  ...rest
}: MetadataFieldCreateDialogProps): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        data-testid="metadata-field-create-dialog"
      >
        <MetadataFieldCreateForm group={group} />
      </DialogContent>
    </Dialog>
  )
}

/** Edit a field of the group: the type and the slug do not change. */
export function MetadataFieldEditDialog({
  ref,
  group,
  field,
  ...rest
}: MetadataFieldEditDialogProps): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        data-testid="metadata-field-edit-dialog"
      >
        <MetadataFieldEditForm
          group={group}
          field={field}
        />
      </DialogContent>
    </Dialog>
  )
}

function MetadataFieldCreateForm({
  group,
}: {
  readonly group: AdministratorUserMetadataGroupShowResponse
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  const { form, isPending, onSubmit } = useMutationForm({
    validator: UserMetadataFieldFormValidator,
    defaults: metadataFieldCreateDefaults,
    fields: METADATA_FIELD_FORM_FIELDS,
    mutation: useUserMetadataFieldCreateMutation,
    error: m.user_metadata_field_dialog_create_error(),
    payload: (values) => {
      // The type is `''` only before choosing, and the validator already stopped it.
      if (values.type === '') return null
      return metadataFieldCreatePayload(group._id, values, values.type)
    },
    async onSuccess(_saved, _values, { client }) {
      await client.invalidateQueries({
        queryKey: queryKeys.userMetadataGroups.all,
      })
      toast.success(m.user_metadata_field_dialog_create_success_title(), {
        description: m.user_metadata_field_dialog_create_success_description(),
      })
      form.reset()
      close()
    },
  })

  return (
    <MetadataFieldForm
      title={m.user_metadata_field_dialog_create_title({ group: group.name })}
      description={m.user_metadata_field_dialog_create_description()}
      formId="metadata-field-create-form"
      form={form}
      isPending={isPending}
      onSubmit={onSubmit}
      closeRef={closeRef}
      typeLocked={false}
    />
  )
}

function MetadataFieldEditForm({
  group,
  field,
}: {
  readonly group: AdministratorUserMetadataGroupShowResponse
  readonly field: AdministratorUserMetadataFieldShowResponse
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()

  const { form, isPending, onSubmit } = useMutationForm({
    validator: UserMetadataFieldFormValidator,
    defaults: metadataFieldToFormValues(field),
    fields: METADATA_FIELD_FORM_FIELDS,
    mutation: useUserMetadataFieldUpdateMutation,
    error: m.user_metadata_field_dialog_edit_error(),
    payload: (values) => metadataFieldUpdatePayload(group._id, field, values),
    async onSuccess(_saved, _values, { client }) {
      await client.invalidateQueries({
        queryKey: queryKeys.userMetadataGroups.all,
      })
      toast.success(m.user_metadata_field_dialog_edit_success_title(), {
        description: m.user_metadata_field_dialog_edit_success_description(),
      })
      close()
    },
  })

  return (
    <MetadataFieldForm
      title={m.user_metadata_field_dialog_edit_title({ name: field.name })}
      description={m.user_metadata_field_dialog_edit_description()}
      formId="metadata-field-edit-form"
      form={form}
      isPending={isPending}
      onSubmit={onSubmit}
      closeRef={closeRef}
      typeLocked
    />
  )
}

type MetadataFieldFormProps = {
  readonly title: string
  readonly description: string
  readonly formId: string
  readonly form: UseFormReturn<MetadataFieldFormValues>
  readonly isPending: boolean
  readonly onSubmit: (event?: React.BaseSyntheticEvent) => Promise<void>
  readonly closeRef: React.RefObject<HTMLButtonElement | null>
  readonly typeLocked: boolean
}

function MetadataFieldForm({
  title,
  description,
  formId,
  form,
  isPending,
  onSubmit,
  closeRef,
  typeLocked,
}: MetadataFieldFormProps): React.JSX.Element {
  const type = useWatch({ control: form.control, name: 'type' })
  const multiple = useWatch({ control: form.control, name: 'multiple' })

  const formatType = formatFieldType(type)
  const isList = type === FIELD_TYPE.DROPDOWN || type === FIELD_TYPE.CATEGORY

  return (
    <FormProvider {...form}>
      <form
        id={formId}
        data-testid={formId}
        onSubmit={detached(onSubmit)}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="grid flex-1 auto-rows-min gap-6 px-4 py-4">
          <FieldGroup>
            <AppField
              name="type"
              control={form.control}
            >
              <TableFieldTypeSelect
                label={m.common_type()}
                placeholder={m.user_metadata_field_form_type_placeholder()}
                disabled={isPending || typeLocked}
                blockedTypes={BLOCKED_METADATA_TYPES}
                required
                onTypeChange={(next) => {
                  // The options belong to the type: changing it clears what was its own.
                  form.clearErrors(['format', 'dropdown', 'category'])
                  form.setValue('format', defaultFormatForFieldType(next))
                  form.setValue('validations', [])
                  form.setValue('dropdown', [])
                  form.setValue('category', [])
                  form.setValue('multiple', false)
                }}
              />
            </AppField>

            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                label={m.user_metadata_field_form_name_label()}
                placeholder={m.user_metadata_field_form_name_placeholder()}
                disabled={isPending}
                required
              />
            </AppField>

            {formatType && (
              <AppField
                name="format"
                control={form.control}
              >
                <TableFieldFormatSelect
                  label={m.user_metadata_field_form_format_label()}
                  fieldType={formatType}
                  disabled={isPending}
                  required
                />
              </AppField>
            )}

            {type === FIELD_TYPE.DROPDOWN && (
              <AppField
                name="dropdown"
                control={form.control}
              >
                <TableFieldDropdownOptions
                  label={m.user_metadata_field_form_options_label()}
                  disabled={isPending}
                  required
                />
              </AppField>
            )}

            {type === FIELD_TYPE.CATEGORY && (
              <AppField
                name="category"
                control={form.control}
              >
                <TableFieldCategoryTree
                  label={m.user_metadata_field_form_categories_label()}
                  required
                />
              </AppField>
            )}
          </FieldGroup>

          <FieldSet className="gap-4">
            <FieldLegend>
              {m.user_metadata_field_form_behavior_legend()}
            </FieldLegend>
            <AppField
              name="required"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={m.user_metadata_field_form_required_label()}
                description={m.user_metadata_field_form_required_description()}
                disabled={isPending}
              />
            </AppField>

            {isList && (
              <AppField
                name="multiple"
                control={form.control}
              >
                <FieldBooleanSwitch
                  label={m.user_metadata_field_form_multiple_label()}
                  description={m.user_metadata_field_form_multiple_description()}
                  disabled={isPending}
                />
              </AppField>
            )}

            <AppField
              name="selfEdit"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={m.user_metadata_field_form_self_edit_label()}
                description={m.user_metadata_field_form_self_edit_description()}
                disabled={isPending}
              />
            </AppField>

            <AppField
              name="visibleInList"
              control={form.control}
            >
              <FieldBooleanSwitch
                label={m.user_metadata_field_form_visible_in_list_label()}
                description={m.user_metadata_field_form_visible_in_list_description()}
                disabled={isPending}
              />
            </AppField>
          </FieldSet>

          {type !== '' && type !== FIELD_TYPE.CATEGORY && (
            <AppField
              name="validations"
              control={form.control}
            >
              <TableFieldValidationsField
                label={m.user_metadata_field_form_validations_label()}
                fieldType={type}
                multiple={multiple}
                disabled={isPending}
                excludedRules={EXCLUDED_METADATA_RULES}
              />
            </AppField>
          )}
        </div>

        <DialogFooter>
          <Button
            type="submit"
            disabled={isPending}
            data-testid={`${formId}-submit-btn`}
          >
            {isPending && <Spinner data-icon="inline-start" />}
            {m.common_save()}
          </Button>
          <DialogClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="outline"
              >
                {m.common_cancel()}
              </Button>
            }
          />
        </DialogFooter>
      </form>
    </FormProvider>
  )
}
