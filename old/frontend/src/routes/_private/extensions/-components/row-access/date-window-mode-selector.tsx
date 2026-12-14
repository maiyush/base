import React from 'react'

import { SingleDatepicker } from '#/components/common/datepicker'
import type { DatepickerValue } from '#/components/common/datepicker'
import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { isValidDate } from '#/lib/date-only'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { endOfLocal, startOfLocal } from '#/lib/local-calendar'
import { m } from '#/paraglide/messages.js'

import type { DateWindowSettings } from './types'
import { slugError } from './types'

type Props = {
  readonly value: DateWindowSettings
  readonly onChange: (value: DateWindowSettings) => void
  readonly disabled?: boolean
}

const DEFAULT_SETTINGS_BY_MODE: Record<
  DateWindowSettings['mode'],
  DateWindowSettings
> = {
  off: { mode: 'off' },
  'createdAt-sliding': { mode: 'createdAt-sliding', slidingDays: 30 },
  'createdAt-fixed': {
    mode: 'createdAt-fixed',
    fixedFrom: null,
    fixedTo: null,
  },
  'field-range': {
    mode: 'field-range',
    validFromSlug: 'valid-from',
    validUntilSlug: 'valid-until',
  },
}

/** "De" saves the start of the local day and "Ate" the end; here the ISO goes back to a day. */
function isoToPickerValue(
  iso: string | null | undefined,
): DatepickerValue | null {
  if (!iso) return null
  const date = new Date(iso)
  if (!isValidDate(date)) return null
  return { startDate: date, endDate: date }
}

const MODE_OPTIONS = [
  {
    id: 'off',
    get label(): string {
      return m.row_access_date_window_off()
    },
  },
  {
    id: 'createdAt-sliding',
    get label(): string {
      return m.row_access_date_window_sliding()
    },
  },
  {
    id: 'createdAt-fixed',
    get label(): string {
      return m.row_access_date_window_fixed()
    },
  },
  {
    id: 'field-range',
    get label(): string {
      return m.row_access_date_window_field_range()
    },
  },
] as const satisfies ReadonlyArray<{
  id: DateWindowSettings['mode']
  label: string
}>

/** The two slugs of the `field-range` mode. */
const SLUG_FIELDS = [
  {
    key: 'validFromSlug',
    id: 'valid-from-slug',
    get label(): string {
      return m.row_access_date_window_valid_from()
    },
    placeholder: 'valid-from',
  },
  {
    key: 'validUntilSlug',
    id: 'valid-until-slug',
    get label(): string {
      return m.row_access_date_window_valid_until()
    },
    placeholder: 'valid-until',
  },
] as const

type SlugFieldKey = (typeof SLUG_FIELDS)[number]['key']

export function DateWindowModeSelector({
  value,
  onChange,
  disabled,
}: Props): React.JSX.Element {
  const radioIdPrefix = React.useId()
  const [errors, setErrors] = React.useState<
    Partial<Record<SlugFieldKey, string>>
  >({})

  function setMode(mode: DateWindowSettings['mode']): void {
    setErrors({})
    onChange(DEFAULT_SETTINGS_BY_MODE[mode])
  }

  function validateSlug(field: SlugFieldKey, slug: string): void {
    const error = slugError(slug)
    setErrors((p) => {
      const next = { ...p }
      delete next[field]
      if (error) next[field] = error
      return next
    })
  }

  return (
    <FieldGroup className="gap-3">
      <FieldSet>
        <FieldLegend variant="label">
          {m.extensions_date_window_mode_selector_time_window_mode()}
        </FieldLegend>
        <RadioGroup
          value={value.mode}
          onValueChange={(next) => {
            // The Base UI value arrives untyped: only a mode passes.
            const option = MODE_OPTIONS.find((item) => item.id === next)
            if (option) setMode(option.id)
          }}
          disabled={disabled}
        >
          {MODE_OPTIONS.map((opt) => (
            <Field
              key={opt.id}
              orientation="horizontal"
              data-disabled={disabled}
            >
              <RadioGroupItem
                id={radioIdPrefix.concat(opt.id)}
                value={opt.id}
              />
              <FieldLabel
                htmlFor={radioIdPrefix.concat(opt.id)}
                className="font-normal"
              >
                {opt.label}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>

      {value.mode === 'createdAt-sliding' && (
        <Field>
          <FieldLabel htmlFor="sliding-days">
            {m.extensions_date_window_mode_selector_last_n_days()}
          </FieldLabel>
          <NumberField
            id="sliding-days"
            min={1}
            max={3650}
            value={value.slidingDays}
            onValueChange={(next) =>
              onChange({
                mode: 'createdAt-sliding',
                slidingDays: next || 1,
              })
            }
            disabled={disabled}
          >
            <NumberFieldInput
              placeholder={m.extensions_date_window_mode_selector_e_g_30()}
            />
          </NumberField>
        </Field>
      )}

      {value.mode === 'createdAt-fixed' && (
        <>
          <Field>
            <FieldLabel htmlFor="fixed-from">
              {m.extensions_date_window_mode_selector_from()}
            </FieldLabel>
            <SingleDatepicker
              id="fixed-from"
              data-testid="date-window-fixed-from"
              value={isoToPickerValue(value.fixedFrom)}
              onChange={(next) => {
                let fixedFrom = null
                if (next?.startDate) {
                  fixedFrom = startOfLocal(next.startDate, 'day').toISOString()
                }
                onChange({ ...value, fixedFrom })
              }}
              disabled={disabled}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="fixed-to">
              {m.extensions_date_window_mode_selector_to()}
            </FieldLabel>
            <SingleDatepicker
              id="fixed-to"
              data-testid="date-window-fixed-to"
              value={isoToPickerValue(value.fixedTo)}
              onChange={(next) => {
                let fixedTo = null
                if (next?.startDate) {
                  fixedTo = endOfLocal(next.startDate, 'day').toISOString()
                }
                onChange({ ...value, fixedTo })
              }}
              disabled={disabled}
            />
          </Field>
        </>
      )}

      {value.mode === 'field-range' && (
        <>
          {SLUG_FIELDS.map((slugField) => (
            <Field
              key={slugField.key}
              data-invalid={Boolean(errors[slugField.key])}
            >
              <FieldLabel htmlFor={slugField.id}>
                {m.extensions_date_window_mode_selector_slug_field({
                  label: slugField.label,
                })}
              </FieldLabel>
              <Input
                id={slugField.id}
                type="text"
                value={value[slugField.key]}
                {...invalidProps(Boolean(errors[slugField.key]), slugField.id)}
                onChange={(e) => {
                  onChange({ ...value, [slugField.key]: e.target.value })
                  validateSlug(slugField.key, e.target.value)
                }}
                disabled={disabled}
                placeholder={slugField.placeholder}
              />
              {errors[slugField.key] && (
                <FieldError id={errorId(slugField.id)}>
                  {errors[slugField.key]}
                </FieldError>
              )}
            </Field>
          ))}
          <FieldDescription>
            {m.extensions_date_window_mode_selector_date_fields_created()}
          </FieldDescription>
        </>
      )}
    </FieldGroup>
  )
}
