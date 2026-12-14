import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import React from 'react'

import type { FilterField } from '#/components/common/list-shell/list-shell-context'
import { Checkbox } from '#/components/ui/checkbox'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { FIELD_TYPE } from '#/lib/entity'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import { ROW_FILTER } from '@lowcodejs/shared'
import type { RowRawFilters } from '@lowcodejs/shared'

import { FilterCategory } from './filter-category'
import { FilterDate } from './filter-date'
import { FilterDropdown } from './filter-dropdown'
import { FilterUser, FilterUserGroup } from './filter-multi-select'
import { FilterRelationship } from './filter-relationship'
import {
  dateEmptyKey,
  filterDate,
  filterList,
  filterPlaceholder,
  filterText,
  isDateEmpty,
  withoutEmpty,
} from './filter-values'
import type { FilterValue, FilterValues } from './filter-values'

export { getActiveFiltersCount, useFilterState } from './use-filter-state'

type FilterFieldsFormProps = {
  readonly fields: ReadonlyArray<FilterField>
  readonly filterValues: FilterValues
  readonly setFilterValues: React.Dispatch<React.SetStateAction<FilterValues>>
  readonly removeFilter: (key: string) => void
  readonly handleMultiValueChange: (
    field: FilterField,
    value: Array<string>,
  ) => void
  readonly search: RowRawFilters
}

export function FilterFieldsForm({
  fields,
  filterValues,
  setFilterValues,
  removeFilter,
  handleMultiValueChange,
  search,
}: FilterFieldsFormProps): React.JSX.Element {
  function setValue(slug: string, value: FilterValue): void {
    setFilterValues((prev) => ({ ...prev, [slug]: value }))
  }

  const renderText = (field: FilterField): React.ReactNode => {
    const isEmpty = filterText(filterValues[field.slug]) === ROW_FILTER.EMPTY
    let text = filterText(filterValues[field.slug])
    if (isEmpty) text = ''
    return (
      <React.Fragment>
        <FilterTextShort
          field={field}
          value={text}
          disabled={isEmpty}
          onChange={(value) => setValue(field.slug, { kind: 'text', value })}
          onRemove={() => removeFilter(field.slug)}
          hasValue={Boolean(search[field.slug])}
        />
        <FilterEmptyToggle
          field={field}
          checked={isEmpty}
          onCheckedChange={(checked) => {
            let value = ''
            if (checked) value = ROW_FILTER.EMPTY
            setValue(field.slug, { kind: 'text', value })
          }}
        />
      </React.Fragment>
    )
  }

  const renderDate = (field: FilterField): React.ReactNode => {
    const emptyKey = dateEmptyKey(field.slug)
    const isEmpty = isDateEmpty(filterText(filterValues[emptyKey]))
    return (
      <React.Fragment>
        <FilterDate
          field={field}
          value={filterDate(filterValues[field.slug])}
          disabled={isEmpty}
          onChange={(value) => setValue(field.slug, { kind: 'date', value })}
        />
        <FilterEmptyToggle
          field={field}
          checked={isEmpty}
          onCheckedChange={(checked) => {
            let value = ''
            if (checked) value = ROW_FILTER.DATE_EMPTY
            setValue(emptyKey, { kind: 'text', value })
          }}
        />
      </React.Fragment>
    )
  }

  // The list filters (options, users, groups, records, categories) have
  // the same contract: checked ids and the same multiple choice handler. The
  // "Vazio" marker stays out of the domain control (user, group and record
  // cannot resolve its id) and goes back together on every change.
  const renderList =
    (List: typeof FilterUser) =>
    (field: FilterField): React.ReactNode => {
      const all = filterList(filterValues[field.slug])
      const isEmpty = all.includes(ROW_FILTER.EMPTY)
      const change = (value: Array<string>, empty: boolean): void => {
        if (empty) {
          handleMultiValueChange(field, [...value, ROW_FILTER.EMPTY])
          return
        }
        handleMultiValueChange(field, value)
      }
      return (
        <React.Fragment>
          <List
            field={field}
            value={withoutEmpty(all)}
            onChange={(value) => change(value, isEmpty)}
          />
          <FilterEmptyToggle
            field={field}
            checked={isEmpty}
            onCheckedChange={(checked) => change(withoutEmpty(all), checked)}
          />
        </React.Fragment>
      )
    }
  const renderUser = renderList(FilterUser)

  // Field type -> filter. A type without an entry draws no filter.
  const RENDER_BY_TYPE: Partial<
    Record<FilterField['type'], (field: FilterField) => React.ReactNode>
  > = {
    [FIELD_TYPE.TEXT_SHORT]: renderText,
    [FIELD_TYPE.TEXT_LONG]: renderText,
    [FIELD_TYPE.DROPDOWN]: renderList(FilterDropdown),
    [FIELD_TYPE.DATE]: renderDate,
    [FIELD_TYPE.CREATED_AT]: renderDate,
    [FIELD_TYPE.UPDATED_AT]: renderDate,
    [FIELD_TYPE.USER]: renderUser,
    [FIELD_TYPE.CREATOR]: renderUser,
    [FIELD_TYPE.UPDATER]: renderUser,
    [FIELD_TYPE.USER_GROUP]: renderList(FilterUserGroup),
    [FIELD_TYPE.RELATIONSHIP]: renderList(FilterRelationship),
    [FIELD_TYPE.CATEGORY]: renderList(FilterCategory),
  }

  return (
    <section
      data-slot="filter-fields"
      data-testid="filter-fields"
      className="flex flex-col gap-4 w-full"
    >
      {fields.map((field) => (
        <div
          key={field.slug}
          data-testid={`filter-${field.slug}`}
          className="flex w-full flex-col relative"
        >
          {RENDER_BY_TYPE[field.type]?.(field)}
        </div>
      ))}
    </section>
  )
}

/**
 * "Vazio": brings only the rows without a value in the field. The label carries
 * the field name: with several filters open, "Vazio" alone did not say which.
 */
function FilterEmptyToggle({
  field,
  checked,
  onCheckedChange,
}: {
  readonly field: FilterField
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
}): React.JSX.Element | null {
  // The desktop panel and the mobile Sheet may mount the same field.
  const controlId = React.useId()
  if (field.emptyFilter === false) return null
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <Checkbox
        id={controlId}
        data-testid={`filter-empty-${field.slug}`}
        aria-label={m.kit_filter_fields_empty_in({ field: field.name })}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
      <label
        htmlFor={controlId}
        className="text-sm text-muted-foreground"
      >
        {m.kit_filter_fields_empty()}
      </label>
    </div>
  )
}

export function FilterTextShort({
  field,
  value,
  onChange,
  onRemove,
  hasValue,
  disabled,
}: {
  readonly field: FilterField
  readonly value: string
  readonly disabled?: boolean
  readonly onChange: (value: string) => void
  readonly onRemove: () => void
  readonly hasValue: boolean
}): React.JSX.Element {
  // The desktop panel and the mobile Sheet may mount the same field.
  const controlId = React.useId()
  return (
    <Field data-slot="filter-text-short">
      <FieldLabel htmlFor={controlId}>
        {resolveFieldLabel(field, 'filter')}
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          id={controlId}
          data-testid={`filter-input-${field.slug}`}
          type="text"
          disabled={disabled}
          placeholder={filterPlaceholder(field)}
          value={value}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onChange(e.target.value)
          }
        />
        <InputGroupAddon align="inline-end">
          {hasValue && (
            <InputGroupButton
              data-testid={`filter-clear-${field.slug}`}
              onClick={onRemove}
              variant="ghost"
              size="icon-xs"
              aria-label={m.kit_filter_fields_clear({
                value: resolveFieldLabel(field, 'filter'),
              })}
            >
              <XIcon />
            </InputGroupButton>
          )}
          {!hasValue && (
            <MagnifyingGlassIcon
              aria-hidden
              className="text-muted-foreground"
            />
          )}
        </InputGroupAddon>
      </InputGroup>
    </Field>
  )
}
