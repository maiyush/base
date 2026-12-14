import { FileTextIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import type { UseFormReturn } from 'react-hook-form'

import {
  FieldFileUpload,
  FieldText,
  TableStyleSelectField,
} from '#/components/common/dynamic-table'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldRequiredMark,
  FieldTitle,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { TABLE_STYLE } from '#/lib/entity'
import { normalizeFieldSlug, normalizeTypedSlug } from '#/lib/field-slug'
import { m } from '#/paraglide/messages.js'
import { requiredText, tableName, z } from '@lowcodejs/shared'
import type { Infer } from '@lowcodejs/shared'

/**
 * The create screen; the body is `WorkspaceTableCreateValidator`.
 *
 * `logoFile` belongs to the file picker and never travels in the body; the image
 * goes up through multipart and what is sent is the URL. The blank slug and logo
 * are `null` (without this the empty slug failed with "Informe o slug"), and
 * `style` offers three of the ten views: the screen only builds those.
 */
export const TableCreateFormValidator = z.object({
  name: tableName(),
  slug: FormSchema.nullableText(),
  logo: FormSchema.nullableText(2048),
  logoFile: FormSchema.fileList(),
  style: FormSchema.basicTableStyle(),
})

/**
 * Clone table: the clone name (`tableName`, the same as a new table) and the
 * source template picked on screen.
 */
export const CloneTableFormValidator = z.object({
  name: tableName(),
  MODEL_CLONE_TABLES: requiredText(),
})

export type TableCreateFormValues = Infer<typeof TableCreateFormValidator>

export const tableCreateFormDefaultValues: TableCreateFormValues = {
  name: '',
  slug: '',
  logo: null,
  logoFile: [],
  style: TABLE_STYLE.LIST,
}

export const TABLE_CREATE_FORM_FIELDS = [
  'name',
  'slug',
  'logo',
  'logoFile',
  'style',
] as const

export function TableFieldsCreate({
  form,
  isPending,
}: {
  readonly form: UseFormReturn<TableCreateFormValues>
  readonly isPending: boolean
}): React.JSX.Element {
  // The URL is born from the name while the user does not touch it; once edited by
  // hand, the name stops overwriting it. Same rules as the backend slug
  // (`slug.service.ts`: lowercase, no accents, hyphens, up to 80).
  // The copy happens on the name typing event, not in an effect that watches the
  // value: it is the user change that moves the URL.
  const slugManuallyEdited = useRef(false)

  return (
    <section
      data-testid="table-create-form-fields"
      className="p-3 sm:p-2"
    >
      <FieldGroup className="gap-4">
        <AppField
          name="logoFile"
          control={form.control}
        >
          <FieldFileUpload
            label={m.tables_form_fields_logo()}
            accept="image/*"
            maxFiles={1}
            maxSize={4 * 1024 * 1024}
            placeholder={m.tables_form_fields_drag_drop_logo_image()}
            shouldDeleteFromStorage
            onStorageChange={(storages) => {
              if (storages[0]?._id) form.setValue('logo', storages[0]._id)
            }}
          />
        </AppField>

        <AppField
          name="name"
          control={form.control}
        >
          <FieldText
            label={m.common_name()}
            placeholder={m.tables_form_fields_type_table_name()}
            disabled={isPending}
            icon={<FileTextIcon />}
            required
            onChangeTransform={(value) => {
              if (!slugManuallyEdited.current) {
                form.setValue('slug', normalizeFieldSlug(value))
              }
              return value
            }}
          />
        </AppField>

        <AppField
          name="slug"
          control={form.control}
        >
          <FieldText
            label="URL"
            placeholder={m.tables_form_fields_e_g_my_table()}
            description={m.tables_form_fields_generated_name_changed_use_lowercase()}
            disabled={isPending}
            onChangeTransform={(value) => {
              slugManuallyEdited.current = true
              return normalizeTypedSlug(value)
            }}
          />
        </AppField>

        <AppField
          name="style"
          control={form.control}
        >
          <TableStyleSelectField
            label={m.tables_form_fields_display_layout()}
            placeholder={m.tables_form_fields_select_display_style()}
            disabled={isPending}
            allowedStyles={[
              TABLE_STYLE.LIST,
              TABLE_STYLE.GALLERY,
              TABLE_STYLE.DOCUMENT,
            ]}
          />
        </AppField>
      </FieldGroup>
    </section>
  )
}

export type CloneTableFormValues = Infer<typeof CloneTableFormValidator>

export const cloneTableFormDefaultValues: CloneTableFormValues = {
  name: '',
  MODEL_CLONE_TABLES: '',
}

export const CLONE_TABLE_FORM_FIELDS = ['name', 'MODEL_CLONE_TABLES'] as const

export function TableFieldsClone({
  form,
  isPending,
}: {
  readonly form: UseFormReturn<CloneTableFormValues>
  readonly isPending: boolean
}): React.JSX.Element {
  const { data: settings, isLoading: isLoadingSettings } = useQuery(
    settingQueryOptions(),
  )
  // The name is born from "Clone de <template>" while the user does not type in it;
  // once edited, switching the template does not overwrite it.
  const nameTouched = useRef(false)

  const allowedTables = settings?.MODEL_CLONE_TABLES ?? []

  if (isLoadingSettings) {
    return (
      <section className="flex flex-col gap-4 p-3 sm:p-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </section>
    )
  }

  return (
    <section
      data-testid="table-clone-form-fields"
      className="p-3 sm:p-2"
    >
      <FieldGroup className="gap-4">
        <AppField
          name="name"
          control={form.control}
        >
          <FieldText
            label={m.common_name()}
            placeholder={m.tables_form_fields_type_table_name()}
            disabled={isPending}
            icon={<FileTextIcon />}
            required
            onChangeTransform={(value) => {
              nameTouched.current = true
              return value
            }}
          />
        </AppField>

        <AppField
          name="MODEL_CLONE_TABLES"
          control={form.control}
        >
          <ModelSelectField
            tables={allowedTables}
            disabled={isPending}
            onModelChange={(modelName) => {
              if (nameTouched.current) return
              form.setValue(
                'name',
                m.tables_clone_default_name({ name: modelName }),
                {
                  shouldValidate: true,
                  shouldDirty: true,
                },
              )
            }}
          />
        </AppField>
      </FieldGroup>
    </section>
  )
}

type ModelSelectFieldProps = {
  readonly tables: ReadonlyArray<{
    _id: string
    name: string
    slug: string
    description: string | null
  }>
  readonly disabled?: boolean
  readonly onModelChange?: (modelName: string) => void
}

function ModelSelectField({
  tables,
  disabled,
  onModelChange,
}: ModelSelectFieldProps): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('ModelSelectField')

  const tableItems = tables.map((table) => ({
    value: table._id,
    label: table.name,
  }))

  if (tables.length === 0) {
    return (
      <Field>
        <FieldTitle>
          {m.tables_form_fields_template()} <FieldRequiredMark />
        </FieldTitle>
        <Alert variant="warning">
          <WarningCircleIcon />
          <AlertDescription>
            {m.tables_form_fields_no_template_available_cloning_configure()}
          </AlertDescription>
        </Alert>
      </Field>
    )
  }

  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>
        {m.tables_form_fields_template()} <FieldRequiredMark />
      </FieldLabel>
      <Select
        items={tableItems}
        value={field.value}
        onValueChange={(value) => {
          field.onChange(value)
          field.onBlur()
          const picked = tables.find((table) => table._id === value)
          if (picked) onModelChange?.(picked.name)
        }}
        disabled={disabled}
      >
        <SelectTrigger
          aria-required
          id={field.name}
          data-testid="clone-model-select"
        >
          <SelectValue placeholder={m.tables_form_fields_select_template()} />
        </SelectTrigger>
        <SelectContent />
      </Select>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
