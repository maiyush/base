import React from 'react'
import { useForm, useFormState } from 'react-hook-form'
import type { Control, UseFormReturn } from 'react-hook-form'

import { AppField } from '#/integrations/react-hook-form/app-field'
import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import type { FieldType } from '#/lib/entity'
import { RowFormSchema } from '#/lib/row-form-schema'
import { getFieldContainerProps } from '#/lib/table'
import type { RowValues } from '#/lib/table'
import type { WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import {
  TableRowCategoryField,
  TableRowDateField,
  TableRowDropdownField,
  TableRowFileField,
  TableRowRelationshipField,
  TableRowRichTextField,
  TableRowTextField,
  TableRowTextareaField,
  TableRowUserField,
} from './index'
import { TableRowUserGroupField } from './table-row-user-group-field'

type RenderRowFormFieldOptions = {
  readonly tableSlug: string
  /** Present only when the field lives inside a FIELD_GROUP. */
  readonly groupSlug?: string
  /**
   * Whether a RELATIONSHIP field is rendered. The relationship card says
   * no: opening a relationship inside another, on the same form, has nowhere
   * to end.
   */
  readonly relationship?: boolean
  /** The record being edited: the RELATIONSHIP combobox does not offer itself. */
  readonly rowId?: string
  /** Field locked while the form submits. */
  readonly disabled?: boolean
}

type Render = (
  field: WorkspaceFieldShowResponse,
  options: RenderRowFormFieldOptions,
) => React.JSX.Element | null

const BY_TYPE: Partial<Record<FieldType, Render>> = {
  [FIELD_TYPE.TEXT_SHORT]: (field, { disabled }) => (
    <TableRowTextField
      field={field}
      disabled={disabled}
    />
  ),
  [FIELD_TYPE.TEXT_LONG]: (field, { disabled }) => {
    if (field.format === FIELD_FORMAT.RICH_TEXT) {
      return (
        <TableRowRichTextField
          field={field}
          disabled={disabled}
        />
      )
    }
    return (
      <TableRowTextareaField
        field={field}
        disabled={disabled}
      />
    )
  },
  [FIELD_TYPE.DROPDOWN]: (field, { tableSlug, groupSlug, disabled }) => (
    <TableRowDropdownField
      field={field}
      disabled={disabled}
      tableSlug={tableSlug}
      groupSlug={groupSlug}
    />
  ),
  [FIELD_TYPE.DATE]: (field, { disabled }) => (
    <TableRowDateField
      field={field}
      disabled={disabled}
    />
  ),
  [FIELD_TYPE.FILE]: (field, { disabled }) => (
    <TableRowFileField
      field={field}
      disabled={disabled}
    />
  ),
  [FIELD_TYPE.RELATIONSHIP]: (
    field,
    { tableSlug, relationship, rowId, disabled },
  ) => {
    if (!relationship) return null
    return (
      <TableRowRelationshipField
        field={field}
        disabled={disabled}
        tableSlug={tableSlug}
        rowId={rowId}
      />
    )
  },
  [FIELD_TYPE.CATEGORY]: (field, { disabled }) => (
    <TableRowCategoryField
      field={field}
      disabled={disabled}
    />
  ),
  [FIELD_TYPE.USER]: (field, { disabled }) => (
    <TableRowUserField
      field={field}
      disabled={disabled}
    />
  ),
  [FIELD_TYPE.USER_GROUP]: (field, { disabled }) => (
    <TableRowUserGroupField
      field={field}
      disabled={disabled}
    />
  ),
}

/**
 * The form field of a row, per type.
 *
 * A type without an entry in the map (HTML_CONTENT, REACTION, EVALUATION, FIELD_GROUP and
 * the natives) has no form field, and returns null.
 */
export function renderRowFormField(
  field: WorkspaceFieldShowResponse,
  options: RenderRowFormFieldOptions,
): React.JSX.Element | null {
  return BY_TYPE[field.type]?.(field, { disabled: false, ...options }) ?? null
}

/**
 * A field on the row form grid: the field width and the type component. The
 * validation is the form's resolver (`RowFormSchema.resolver`).
 */
export function RowFormFieldCell({
  field,
  control,
  options,
}: {
  readonly field: WorkspaceFieldShowResponse
  readonly control: Control<RowValues>
  readonly options: RenderRowFormFieldOptions
}): React.JSX.Element {
  return (
    <div {...getFieldContainerProps(field.widthInForm)}>
      <AppField
        name={field.slug}
        control={control}
      >
        {renderRowFormField(field, options)}
      </AppField>
    </div>
  )
}

type SaveOnChangeForm = {
  readonly form: UseFormReturn<RowValues>
  readonly isDirty: boolean
  readonly triggerSaveRef: React.RefObject<() => void>
}

/**
 * The form of the cards that save on every value change (group item,
 * linked record). Relationship/date/user/category/file only fire
 * `onChange` on select (they do not blur), so `watch` covers both cases
 * with a single listener. The caller points `triggerSaveRef.current` at the
 * `useAutoSave` `triggerSave`. `fields` are the ones the card draws: the
 * resolver validates them by the shared schema.
 */
export function useSaveOnChangeForm(
  defaultValues: RowValues,
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): SaveOnChangeForm {
  const triggerSaveRef = React.useRef<() => void>((): void => {})
  const form = useForm<RowValues>({
    defaultValues,
    resolver: RowFormSchema.resolver(fields),
    mode: 'onTouched',
  })

  // `subscribe`, not the `watch` callback (which the compiler treats as an
  // incompatible library and skips the component): notifies on every new value without
  // re-rendering (_doc-lib/react-hook-form.md#docs/useform/watch,
  // react-hook-form.com/docs/useform/subscribe).
  React.useEffect(
    () =>
      form.subscribe({
        formState: { values: true },
        callback: (): void => {
          triggerSaveRef.current()
        },
      }),
    [form],
  )

  // `useFormState`, not `form.formState.isDirty`: the proxy only subscribes on a
  // render read, and with a stable `form` the React Compiler memoized that read,
  // so `isDirty` stayed false and the group item never saved (TASKS 20.41,
  // _doc-lib/react-hook-form.md#docs/useform/formstate,
  // react-hook-form.com/docs/useformstate).
  const { isDirty } = useFormState({ control: form.control })

  return { form, isDirty, triggerSaveRef }
}
