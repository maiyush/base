import { PlusIcon } from '@phosphor-icons/react'
import type { QueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import { HiddenChipsCount } from '#/components/common/option-combobox'
import { Button } from '#/components/ui/button'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import { Field, FieldError } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { KitFieldValue } from '#/integrations/react-hook-form/field-value'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldDropdownOptionCreateMutation,
  useGroupFieldUpdateMutation,
} from '#/integrations/tanstack-query/mutations/field'
import {
  getDropdownContrastStyle,
  getNextDropdownOptionColor,
  toneVars,
} from '#/lib/chip-color'
import { splitVisibleChips } from '#/lib/combobox-search'
import { buildFieldPayload } from '#/lib/field-payload'
import { resolveFieldLabel } from '#/lib/table'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  WorkspaceFieldDropdownResponse,
} from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowDropdownFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
  readonly tableSlug?: string
  readonly groupSlug?: string
}

type DropdownOption = {
  readonly value: string
  readonly label: string
  readonly color?: string | null
}

function normalizeDropdownLabel(label: string): string {
  return label.trim().toLowerCase()
}

function hasDropdownOptionLabel(
  dropdown: ReadonlyArray<DropdownOption>,
  label: string,
): boolean {
  const normalizedLabel = normalizeDropdownLabel(label)
  return dropdown.some(
    (item) => normalizeDropdownLabel(item.label) === normalizedLabel,
  )
}

function appendUniqueDropdownOption(
  dropdown: Array<WorkspaceFieldDropdownResponse>,
  option: WorkspaceFieldDropdownResponse,
): Array<WorkspaceFieldDropdownResponse> {
  const normalizedLabel = normalizeDropdownLabel(option.label)
  const currentDropdown = dropdown.filter((item) => {
    return (
      item.id !== option.id &&
      normalizeDropdownLabel(String(item.label)) !== normalizedLabel
    )
  })

  return [...currentDropdown, option]
}

function getCustomOptionErrorMessage(caught: unknown): string {
  const error = HTTPError.from(caught)
  if (!error) return m.rows_dropdown_create_option_error()

  return (
    error.errors?.dropdown ??
    error.message ??
    m.rows_dropdown_create_option_error()
  )
}

export function TableRowDropdownField({
  field,
  disabled,
  tableSlug,
  groupSlug,
}: TableRowDropdownFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<Array<string>>('TableRowDropdownField')
  const isMultiple = field.multiple
  const anchorRef = useComboboxAnchor()
  const [inputValue, setInputValue] = React.useState('')
  const [localDropdown, setLocalDropdown] = React.useState<
    Array<WorkspaceFieldDropdownResponse>
  >(() => field.dropdown ?? [])

  const [seenDropdown, setSeenDropdown] = React.useState(field.dropdown)
  if (seenDropdown !== field.dropdown) {
    setSeenDropdown(field.dropdown)
    setLocalDropdown(field.dropdown ?? [])
  }

  function computeItems(): Array<DropdownOption> {
    return localDropdown.map((d: WorkspaceFieldDropdownResponse) => ({
      value: String(d.id),
      label: String(d.label),
      color: d.color ?? null,
    }))
  }
  const items: Array<DropdownOption> = computeItems()

  const selectedIds = KitFieldValue.optionIds(formField.value)

  React.useEffect(() => {
    if (!isMultiple) return
    if (KitFieldValue.isList(formField.value)) return
    formField.onChange(selectedIds)
  }, [formField, isMultiple, selectedIds])

  const selectedOptions = items.filter((item) =>
    selectedIds.includes(item.value),
  )

  const customLabel = inputValue.trim()
  const canCreateCustomOption =
    Boolean(field.allowCustomDropdownOptions) &&
    Boolean(tableSlug) &&
    !disabled &&
    customLabel.length > 0 &&
    !hasDropdownOptionLabel(items, customLabel)

  // A custom option created on the fly. Table field: its own route, with the right
  // of whoever fills the record (the PUT of the whole field required UPDATE_FIELD).
  // Group subfield: still through the group field PUT.
  // The two routes return the list in different places; the rest (local
  // list, reread table and the error toast) is the same.
  async function applyOptionList(
    dropdown: Array<WorkspaceFieldDropdownResponse> | undefined,
    slug: string,
    client: QueryClient,
  ): Promise<void> {
    setLocalDropdown(dropdown ?? [])
    await invalidateResources(client, [['table', slug]])
  }
  const onOptionError = (error: unknown): void => {
    toast.error(getCustomOptionErrorMessage(error))
  }

  const createCustomOptionMutation = useFieldDropdownOptionCreateMutation({
    onSuccess: (response, { slug }, _onMutateResult, { client }) =>
      applyOptionList(response.field.dropdown, slug, client),
    onError: onOptionError,
  })

  const createCustomGroupOptionMutation = useGroupFieldUpdateMutation({
    onSuccess: (response, { tableSlug: slug }, _onMutateResult, { client }) =>
      applyOptionList(response.dropdown, slug, client),
    onError: onOptionError,
  })

  const createCustomOption = async (): Promise<void> => {
    if (
      !tableSlug ||
      !canCreateCustomOption ||
      createCustomOptionMutation.isPending
    ) {
      return
    }

    const previousDropdown = localDropdown
    const previousSelectedIds = selectedIds

    const newOption: WorkspaceFieldDropdownResponse = {
      id: uuid(),
      label: customLabel,
      color: getNextDropdownOptionColor(localDropdown.length),
    }

    setLocalDropdown((current) =>
      appendUniqueDropdownOption(current, newOption),
    )

    let nextIds = [newOption.id]
    if (isMultiple) nextIds = [...selectedIds, newOption.id]
    formField.onChange(nextIds)
    formField.onBlur()
    setInputValue('')

    // The values come out before the `try`: compiler 1.0 does not compile `??`, `||`
    // or a ternary inside try/catch.
    // The PUT of the whole field: what the field form has, with the new list.
    const groupFieldData = buildFieldPayload(field, {
      dropdown: appendUniqueDropdownOption(localDropdown, newOption),
      tip: field.tip ?? null,
      allowCustomDropdownOptions: field.allowCustomDropdownOptions ?? false,
      allowCreateRelationshipRecords:
        field.allowCreateRelationshipRecords ?? false,
      group: field.group,
    })
    const optionColor = newOption.color ?? null

    try {
      if (groupSlug) {
        await createCustomGroupOptionMutation.mutateAsync({
          tableSlug,
          groupSlug,
          fieldId: field._id,
          data: groupFieldData,
        })
        return
      }

      await createCustomOptionMutation.mutateAsync({
        slug: tableSlug,
        fieldId: field._id,
        id: newOption.id,
        label: newOption.label,
        color: optionColor,
      })
    } catch {
      setLocalDropdown(previousDropdown)
      formField.onChange(previousSelectedIds)
    }
  }

  const handleValueChange = (
    value:
      DropdownOption | Array<DropdownOption> | string | Array<string> | null,
  ): void => {
    formField.onChange(KitFieldValue.optionIds(value))
    setInputValue('')
  }

  const handleInputKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ): void => {
    if (event.key !== 'Enter' || !canCreateCustomOption) return
    event.preventDefault()
    void createCustomOption()
  }

  let createOptionContent = (
    <ComboboxEmpty>
      {m.rows_table_row_dropdown_field_no_option_found_try_another()}
    </ComboboxEmpty>
  )
  if (canCreateCustomOption) {
    createOptionContent = (
      <div className="p-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2"
          disabled={createCustomOptionMutation.isPending}
          onClick={() => void createCustomOption()}
        >
          {createCustomOptionMutation.isPending && (
            <Spinner
              aria-hidden
              data-icon="inline-start"
            />
          )}
          {!createCustomOptionMutation.isPending && (
            <PlusIcon data-icon="inline-start" />
          )}
          <span>{m.rows_table_row_dropdown_field_create({ customLabel })}</span>
        </Button>
      </div>
    )
  }

  const optionsContent = (
    <>
      <ComboboxList>
        {(opt: DropdownOption): React.ReactNode => (
          <ComboboxItem
            key={opt.value}
            value={opt}
            className="mb-1 last:mb-0"
            style={toneVars(opt.color, { background: 28 })}
          >
            {opt.label}
          </ComboboxItem>
        )}
      </ComboboxList>
      {createOptionContent}
    </>
  )

  if (isMultiple) {
    return (
      <Field
        data-slot="table-row-dropdown-field"
        data-testid="table-row-dropdown"
        data-invalid={isInvalid}
      >
        <TableRowFieldLabel
          field={field}
          htmlFor={formField.name}
        />

        <Combobox
          items={items}
          multiple
          value={selectedOptions}
          onValueChange={handleValueChange}
          itemToStringLabel={(opt: DropdownOption) => opt.label}
          inputValue={inputValue}
          onInputValueChange={setInputValue}
          disabled={disabled}
        >
          <ComboboxChips ref={anchorRef}>
            <ComboboxValue>
              {(values: Array<DropdownOption>): React.ReactNode => {
                let chipsPlaceholder: string = m.rows_field_select_placeholder({
                  field: resolveFieldLabel(field, 'form').toLowerCase(),
                })
                if (values.length > 0) {
                  chipsPlaceholder = ''
                }
                const { visible, hiddenCount } = splitVisibleChips(
                  values,
                  field.visibleChipsLimit,
                )
                return (
                  <>
                    {visible.map((opt) => (
                      <ComboboxChip
                        key={opt.value}
                        aria-label={opt.label}
                        style={getDropdownContrastStyle(opt.color)}
                      >
                        {opt.label}
                      </ComboboxChip>
                    ))}
                    <HiddenChipsCount count={hiddenCount} />
                    <ComboboxChipsInput
                      id={formField.name}
                      aria-required={field.required || undefined}
                      placeholder={chipsPlaceholder}
                      onKeyDown={handleInputKeyDown}
                    />
                  </>
                )
              }}
            </ComboboxValue>
          </ComboboxChips>

          <ComboboxContent anchor={anchorRef}>{optionsContent}</ComboboxContent>
        </Combobox>

        {isInvalid && (
          <FieldError
            id={errorId}
            errors={errors}
          />
        )}
      </Field>
    )
  }

  return (
    <Field
      data-slot="table-row-dropdown-field"
      data-testid="table-row-dropdown"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />

      <Combobox
        items={items}
        value={selectedOptions[0] ?? null}
        onValueChange={handleValueChange}
        itemToStringLabel={(opt: DropdownOption) => opt.label}
        inputValue={inputValue}
        onInputValueChange={setInputValue}
        disabled={disabled}
      >
        <ComboboxInput
          id={formField.name}
          aria-required={field.required || undefined}
          placeholder={
            selectedOptions[0]?.label ||
            m.rows_field_select_placeholder({
              field: resolveFieldLabel(field, 'form').toLowerCase(),
            })
          }
          showClear={selectedOptions.length > 0}
          onKeyDown={handleInputKeyDown}
        />
        <ComboboxContent>{optionsContent}</ComboboxContent>
      </Combobox>

      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
