import { useId } from 'react'

import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import { Checkbox } from '#/components/ui/checkbox'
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
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { splitCommaList } from '#/lib/comma-list'
import { FIELD_VALIDATION } from '#/lib/entity'
import { FIELD_VALIDATION_OPTIONS } from '#/lib/labels'
import type { FieldValidationOption } from '#/lib/labels'
import {
  validationConfigList,
  validationConfigNumber,
} from '#/lib/validation-config'
import { m } from '#/paraglide/messages.js'
import type {
  FieldValidationConfig,
  FieldValidationSetting,
  ValueOf,
} from '@lowcodejs/shared'

import { ValidationMultiSelect } from './validation-multi-select'

type TableFieldValidationsFieldProps = {
  readonly label: string
  /** Raw string (comes from the form store), compared against `FIELD_TYPE`. */
  readonly fieldType: string
  readonly multiple?: boolean
  readonly disabled?: boolean
  /**
   * Rules this screen does not offer. The user metadata has no table to count
   * rows in, so the unique-value ones stay out.
   */
  readonly excludedRules?: ReadonlyArray<string>
}

const CONFIG_RULES = [
  FIELD_VALIDATION.IS_IN_RANGE,
  FIELD_VALIDATION.IS_NOT,
] as const satisfies ReadonlyArray<ValueOf<typeof FIELD_VALIDATION>>

function isConfigRule(rule: string): boolean {
  return CONFIG_RULES.some((r) => r === rule)
}

/** The two range limits, in the fields order. */
const RANGE_BOUNDS = [
  {
    key: 'min',
    get label(): string {
      return m.fields_validation_range_min()
    },
  },
  {
    key: 'max',
    get label(): string {
      return m.fields_validation_range_max()
    },
  },
] as const

function appliesToField(
  option: FieldValidationOption,
  fieldType: string,
  multiple: boolean,
): boolean {
  const typeOk =
    option.types.length === 0 || option.types.some((type) => type === fieldType)
  if (!typeOk) return false
  if (option.multipleOnly && !multiple) return false
  return true
}

// The `config` contract keeps min/max as strings ('' = no limit); the
// NumberField works with `number | null`, so it converts at the edge.
function readConfigNumber(
  config: FieldValidationConfig,
  key: string,
): number | null {
  return validationConfigNumber(config[key])
}

function numberToConfigString(value: number | null): string {
  if (value === null) return ''
  return String(value)
}

function readConfigValuesCsv(config: FieldValidationConfig): string {
  return validationConfigList(config.values)
    .map((item) => String(item))
    .join(', ')
}

export function TableFieldValidationsField({
  label,
  fieldType,
  multiple = false,
  disabled,
  excludedRules = [],
}: TableFieldValidationsFieldProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<
    Array<FieldValidationSetting>
  >('TableFieldValidationsField')
  const simpleId = useId()
  const ariaInvalid = isInvalid || undefined
  const value = field.value ?? []

  const options = FIELD_VALIDATION_OPTIONS.filter(
    (option) =>
      appliesToField(option, fieldType, multiple) &&
      !excludedRules.includes(option.value),
  )

  const simpleOptions = options.filter((o) => !isConfigRule(o.value))
  const configOptions = options.filter((o) => isConfigRule(o.value))

  const simpleActive = value
    .filter((v) => !isConfigRule(v.rule))
    .map((v) => v.rule)

  function handleSimpleChange(rules: Array<string>): void {
    const configValidations = value.filter((v) => isConfigRule(v.rule))
    // `rules` comes from the multi-select whose options are `simpleOptions`: finding the
    // option returns the value already typed as FIELD_VALIDATION, without a cast.
    const newSimple: Array<FieldValidationSetting> = rules.flatMap((r) => {
      const option = simpleOptions.find((o) => o.value === r)
      if (!option) return []
      return [{ rule: option.value, config: {} }]
    })
    field.onChange([...newSimple, ...configValidations])
  }

  function toggle(
    rule: ValueOf<typeof FIELD_VALIDATION>,
    checked: boolean,
  ): void {
    let next: Array<FieldValidationSetting> = []
    if (checked) next = [...value, { rule, config: {} }]
    if (!checked) next = value.filter((item) => item.rule !== rule)
    field.onChange(next)
  }

  function updateConfig(
    rule: ValueOf<typeof FIELD_VALIDATION>,
    patch: FieldValidationConfig,
  ): void {
    const next = value.map((item) => {
      if (item.rule !== rule) return item
      return { ...item, config: { ...item.config, ...patch } }
    })
    field.onChange(next)
  }

  return (
    <FieldSet
      data-slot="table-field-validations-field"
      data-testid="table-field-validations-field"
      data-invalid={isInvalid}
      className="gap-3"
    >
      <FieldLegend variant="label">{label}</FieldLegend>

      {options.length === 0 && (
        <FieldDescription>
          {m.kit_table_field_validations_field_no_validation_available_field_type()}
        </FieldDescription>
      )}

      {options.length > 0 && (
        <FieldGroup className="gap-3">
          {simpleOptions.length > 0 && (
            <Field data-invalid={isInvalid}>
              <FieldLabel
                htmlFor={simpleId}
                className="sr-only"
              >
                {label}
              </FieldLabel>
              <ValidationMultiSelect
                id={simpleId}
                options={simpleOptions}
                value={simpleActive}
                onValueChange={handleSimpleChange}
                disabled={disabled}
              />
            </Field>
          )}

          {configOptions.map((option) => {
            const selected = value.find((item) => item.rule === option.value)
            const checked = Boolean(selected)
            const checkboxId = 'validation-' + option.value

            return (
              <div
                key={option.value}
                className="flex flex-col gap-2"
              >
                <Field
                  orientation="horizontal"
                  className="gap-2"
                  data-disabled={disabled}
                >
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    disabled={disabled}
                    aria-invalid={ariaInvalid}
                    onCheckedChange={(state) =>
                      toggle(option.value, state === true)
                    }
                  />
                  <FieldLabel
                    htmlFor={checkboxId}
                    className="font-normal"
                  >
                    {option.label}
                    {option.async && (
                      <span className="text-muted-foreground text-xs">
                        {m.kit_table_field_validations_field_validated_server()}
                      </span>
                    )}
                  </FieldLabel>
                </Field>

                {selected && option.value === FIELD_VALIDATION.IS_IN_RANGE && (
                  <div className="ml-6 flex items-center gap-2">
                    {RANGE_BOUNDS.map((bound) => (
                      <NumberField
                        key={bound.key}
                        disabled={disabled}
                        value={readConfigNumber(selected.config, bound.key)}
                        onValueChange={(next) =>
                          updateConfig(option.value, {
                            [bound.key]: numberToConfigString(next),
                          })
                        }
                      >
                        <NumberFieldInput
                          placeholder={bound.label}
                          aria-label={bound.label}
                          aria-invalid={ariaInvalid}
                        />
                      </NumberField>
                    ))}
                  </div>
                )}

                {selected && option.value === FIELD_VALIDATION.IS_NOT && (
                  <div className="ml-6">
                    <Input
                      placeholder={m.kit_table_field_validations_field_disallowed_values_comma_separated()}
                      aria-label={m.kit_table_field_validations_field_disallowed_values()}
                      aria-invalid={ariaInvalid}
                      disabled={disabled}
                      value={readConfigValuesCsv(selected.config)}
                      onChange={(event) =>
                        updateConfig(option.value, {
                          values: splitCommaList(event.target.value),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )
          })}
        </FieldGroup>
      )}

      {isInvalid && (
        <FieldError
          className="mt-1"
          errors={errors}
        />
      )}
    </FieldSet>
  )
}
