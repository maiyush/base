import { UploadIcon } from '@phosphor-icons/react'
import React from 'react'

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '#/components/ui/combobox'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import { Kbd } from '#/components/ui/kbd'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { numberFieldValue } from '#/lib/br-number'
import { invalidProps } from '#/lib/form-a11y'
import { m } from '#/paraglide/messages.js'

import type { SettingsCardProps } from './settings-constants'
import { SettingsCard } from './settings-editable-card'
import { SettingsNumberField } from './settings-text-field'

const BYTES_PER_MB = 1048576

// The extensions the list offers out of the box; any other comes in by typing and
// pressing Enter.
const PRESET_FILE_TYPES = [
  'pdf',
  'csv',
  'png',
  'jpeg',
  'jpg',
  'webp',
  'gif',
  'svg',
  'txt',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'zip',
] as const

// The form value stays in bytes (the API `FILE_UPLOAD_MAX_SIZE`); the screen speaks
// MB. Nobody thinks in 10485760.
function bytesToMbText(bytes: string): string {
  if (bytes.trim() === '') return ''
  const value = numberFieldValue(bytes)
  if (value === null) return bytes
  return String(Math.round((value / BYTES_PER_MB) * 100) / 100)
}

function mbTextToBytes(mb: string): string {
  if (mb.trim() === '') return ''
  const value = numberFieldValue(mb.replace(',', '.'))
  if (value === null) return mb
  return String(Math.round(value * BYTES_PER_MB))
}

function MaxSizeMbInput({
  id,
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
}: {
  readonly id: string
  readonly value: string
  readonly onChange: (bytes: string) => void
  readonly onBlur: () => void
  readonly disabled: boolean
  readonly invalid: boolean
}): React.JSX.Element {
  // The typed text stays local: converting on every keystroke swallowed the "1," of
  // "1,5" on the way back from bytes to MB.
  const [text, setText] = React.useState(() => bytesToMbText(value))

  // A form reset (Cancel) swaps the value from outside: the text follows. Reset
  // during render against the value already seen, not an effect (frontend.md §2); text
  // that already equals the value stays as typed.
  const [seenValue, setSeenValue] = React.useState(value)
  if (value !== seenValue) {
    setSeenValue(value)
    if (mbTextToBytes(text) !== value) setText(bytesToMbText(value))
  }

  return (
    <InputGroup>
      <InputGroupInput
        data-testid="settings-max-file-size-input"
        disabled={disabled}
        id={id}
        name={id}
        inputMode="decimal"
        placeholder="10"
        value={text}
        {...invalidProps(invalid, id)}
        onBlur={onBlur}
        onChange={(e) => {
          setText(e.target.value)
          onChange(mbTextToBytes(e.target.value))
        }}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>MB</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  )
}

function splitTypes(value: string): Array<string> {
  return value
    .split(';')
    .map((type) => type.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean)
}

function AcceptedTypesChips({
  id,
  value,
  onChange,
  onBlur,
  disabled,
}: {
  readonly id: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onBlur: () => void
  readonly disabled: boolean
}): React.JSX.Element {
  const anchorRef = useComboboxAnchor()
  const [query, setQuery] = React.useState('')
  const selected = splitTypes(value)
  const items = [...new Set([...PRESET_FILE_TYPES, ...selected])]
  const typed = query.trim().toLowerCase().replace(/^\./, '')

  // The form keeps the list as semicolon-separated text, which is what
  // `detail.tsx` builds and splits on submit.
  function commit(next: Array<string>): void {
    onChange([...new Set(next)].join(';'))
  }

  return (
    <Combobox
      items={items}
      multiple
      value={selected}
      onValueChange={(next: Array<string>) => commit(next)}
      inputValue={query}
      onInputValueChange={setQuery}
      disabled={disabled}
    >
      <ComboboxChips
        ref={anchorRef}
        className="w-full"
      >
        <ComboboxValue>
          {(values: Array<string>): React.ReactNode => {
            let placeholder: string =
              m.settings_card_upload_extension_placeholder()
            if (values.length > 0) placeholder = ''
            return (
              <React.Fragment>
                {values.map((type) => (
                  <ComboboxChip
                    key={type}
                    aria-label={type}
                  >
                    {type}
                  </ComboboxChip>
                ))}
                <ComboboxChipsInput
                  id={id}
                  data-testid="settings-accepted-types-input"
                  placeholder={placeholder}
                  onBlur={onBlur}
                  onKeyDown={(event) => {
                    // Enter adds what was typed, from the list or not.
                    if (event.key !== 'Enter' || !typed) return
                    event.preventDefault()
                    event.preventBaseUIHandler()
                    commit([...selected, typed])
                    setQuery('')
                  }}
                />
              </React.Fragment>
            )
          }}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchorRef}>
        <ComboboxEmpty>
          {typed && (
            <span>
              <Kbd>Enter</Kbd> {m.settings_card_upload_add({ typed })}
            </span>
          )}
          {!typed && m.settings_card_upload_no_extension_found_type_extension()}
        </ComboboxEmpty>
        <ComboboxList>
          {(type: string): React.ReactNode => (
            <ComboboxItem
              key={type}
              value={type}
            >
              {type}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

/** The upload size limit, typed in MB and kept in bytes. */
function FieldMaxSizeMb({
  disabled,
}: {
  readonly disabled: boolean
}): React.JSX.Element {
  const { field, isInvalid, errors, errorId } =
    useFieldValidation<string>('FieldMaxSizeMb')
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>
        {m.settings_card_upload_maximum_file_size()}
      </FieldLabel>
      <MaxSizeMbInput
        id={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        disabled={disabled}
        invalid={isInvalid}
      />
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}

/** The accepted extensions, as chips over the `;`-separated text. */
function FieldAcceptedTypes({
  disabled,
}: {
  readonly disabled: boolean
}): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('FieldAcceptedTypes')
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>
        {m.settings_card_upload_accepted_file_types()}
      </FieldLabel>
      <FieldDescription>
        {m.settings_card_upload_choose_list_type_extension_press()}{' '}
        <Kbd>Enter</Kbd>
      </FieldDescription>
      <AcceptedTypesChips
        id={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        disabled={disabled}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}

export function UploadCard({
  form,
  isDisabled,
  footer,
}: SettingsCardProps): React.JSX.Element {
  return (
    <SettingsCard
      icon={UploadIcon}
      title={m.settings_card_upload_upload_settings()}
      description={m.settings_card_upload_configure_file_upload_storage_options()}
      footer={footer}
    >
      <FieldGroup className="gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <AppField
            name="FILE_UPLOAD_MAX_SIZE"
            control={form.control}
          >
            <FieldMaxSizeMb disabled={isDisabled} />
          </AppField>

          <SettingsNumberField
            control={form.control}
            name="FILE_UPLOAD_MAX_FILES_PER_UPLOAD"
            label={m.settings_card_upload_maximum_files_per_upload()}
            placeholder="5"
            testId="settings-max-files-input"
            disabled={isDisabled}
          />
        </div>

        <AppField
          name="FILE_UPLOAD_ACCEPTED"
          control={form.control}
        >
          <FieldAcceptedTypes disabled={isDisabled} />
        </AppField>
      </FieldGroup>
    </SettingsCard>
  )
}
