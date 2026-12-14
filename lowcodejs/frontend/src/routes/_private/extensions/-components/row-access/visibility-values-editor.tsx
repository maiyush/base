import { XIcon } from '@phosphor-icons/react'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldTitle,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { m } from '#/paraglide/messages.js'

import { MAX_VISIBILITY_VALUES, VISIBILITY_VALUE_REGEX } from './types'

type Props = {
  readonly values: Array<string>
  /** `groupMatrix` follows `values`: removing a value removes the key from the matrix. */
  readonly matrix: Record<string, Array<string>>
  readonly onChange: (
    values: Array<string>,
    matrix: Record<string, Array<string>>,
  ) => void
  readonly disabled?: boolean
}

export function VisibilityValuesEditor({
  values,
  matrix,
  onChange,
  disabled,
}: Props): React.JSX.Element {
  const [draft, setDraft] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const inputId = React.useId()

  function add(): void {
    const v = draft.trim().toUpperCase()
    if (!v) return
    if (!VISIBILITY_VALUE_REGEX.test(v)) {
      setError(m.row_access_values_format())
      return
    }
    if (values.includes(v)) {
      setError(m.row_access_values_duplicate({ value: v }))
      return
    }
    if (values.length >= MAX_VISIBILITY_VALUES) {
      setError(m.row_access_values_max({ max: MAX_VISIBILITY_VALUES }))
      return
    }
    const nextValues = [...values, v]
    // A new value comes in with an empty array; the user checks groups in the GroupMatrix
    const nextMatrix = { ...matrix, [v]: [] }
    onChange(nextValues, nextMatrix)
    setDraft('')
    setError(null)
  }

  function remove(value: string): void {
    if (values.length <= 2) {
      setError(m.row_access_values_min())
      return
    }
    const nextValues = values.filter((v) => v !== value)
    const nextMatrix = { ...matrix }
    delete nextMatrix[value]
    onChange(nextValues, nextMatrix)
    setError(null)
  }

  function handleKey(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      add()
    }
  }

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldTitle>
        {m.extensions_visibility_values_editor_available_values_visibility_field()}
      </FieldTitle>
      <div className="flex flex-wrap gap-2">
        {values.map((value) => (
          <Badge
            key={value}
            variant="secondary"
            className="py-1 font-mono"
          >
            {value}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={disabled || values.length <= 2}
              onClick={() => remove(value)}
              className="ml-1 size-4 opacity-70 hover:opacity-100"
              aria-label={m.extensions_visibility_values_editor_remove({
                value,
              })}
            >
              <XIcon />
            </Button>
          </Badge>
        ))}
      </div>
      <InputGroup>
        <InputGroupInput
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setError(null)
          }}
          onKeyDown={handleKey}
          disabled={disabled || values.length >= MAX_VISIBILITY_VALUES}
          placeholder={m.extensions_visibility_values_editor_e_g_confidential()}
          id={inputId}
          aria-label={m.extensions_visibility_values_editor_new_visibility_value()}
          {...invalidProps(Boolean(error), inputId)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            variant="secondary"
            onClick={add}
            disabled={
              disabled ||
              !draft.trim() ||
              values.length >= MAX_VISIBILITY_VALUES
            }
          >
            {m.common_add()}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {error && <FieldError id={errorId(inputId)}>{error}</FieldError>}
      <FieldDescription>
        {m.extensions_visibility_values_editor_2_values_upper_snake_case({
          MAX_VISIBILITY_VALUES,
        })}
      </FieldDescription>
    </Field>
  )
}
