import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowsClockwiseIcon,
  EyeIcon,
  EyeSlashIcon,
} from '@phosphor-icons/react'
import React from 'react'
import { useForm } from 'react-hook-form'

import { FieldText, FieldTextarea } from '#/components/common/dynamic-table'
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { AppField } from '#/integrations/react-hook-form/app-field'
import {
  FieldIdPrefixProvider,
  useFieldValidation,
} from '#/integrations/react-hook-form/use-field-validation'
import {
  usePasswordEntryCreateMutation,
  usePasswordEntryUpdateMutation,
} from '#/integrations/tanstack-query/mutations/extensions/apps'
import { detached } from '#/lib/detached'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import { PasswordsSchemas, z } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'

import {
  FormDialog,
  FormDialogFooter,
  useFormDialogSubmit,
} from './form-dialog'
import { entryPayload, invalidatePasswords } from './passwords-types'
import type { EntryFormValues, PasswordEntry } from './passwords-types'

type EntryDialogProps = Merge<
  Omit<React.ComponentProps<typeof FormDialog>, 'children'>,
  {
    channelId: string
    entry?: PasswordEntry | null
  }
>

const entryBody = PasswordsSchemas.createEntry()

/**
 * The entry dialog; the body is `PasswordsEntryCreateValidator` /
 * `PasswordsEntryUpdateValidator`. Secret and notes are not trimmed, as on the
 * API; the blank optional texts come out `''`, as the screen holds them.
 */
export const PasswordEntryFormValidator = z.object({
  title: entryBody.title,
  username: entryBody.username.unwrap().unwrap(),
  url: entryBody.url.transform((value) => value ?? ''),
  secret: entryBody.secret,
  notes: entryBody.notes.transform((value) => value ?? ''),
})

const ENTRY_FIELDS = [
  'title',
  'username',
  'url',
  'secret',
  'notes',
] as const satisfies ReadonlyArray<keyof EntryFormValues>

function initialValues(entry?: PasswordEntry | null): EntryFormValues {
  if (!entry) {
    return { title: '', username: '', url: '', secret: '', notes: '' }
  }
  return {
    title: entry.title,
    username: entry.username ?? '',
    url: entry.url ?? '',
    secret: entry.secret,
    notes: entry.notes ?? '',
  }
}

const PASSWORD_ALPHABET =
  'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*?'

function generatePassword(length = 20): string {
  const values = new Uint32Array(length)
  crypto.getRandomValues(values)
  let result = ''
  for (const value of values) {
    result += PASSWORD_ALPHABET.charAt(value % PASSWORD_ALPHABET.length)
  }
  return result
}

export function EntryDialog({
  channelId,
  entry,
  ...rest
}: EntryDialogProps): React.JSX.Element {
  return (
    <FormDialog {...rest}>
      <EntryDialogForm
        channelId={channelId}
        entry={entry}
      />
    </FormDialog>
  )
}

function EntryDialogForm({
  channelId,
  entry,
}: {
  channelId: string
  entry?: PasswordEntry | null
}): React.JSX.Element {
  const isEdit = Boolean(entry)
  const form = useForm<
    z.input<typeof PasswordEntryFormValidator>,
    unknown,
    EntryFormValues
  >({
    resolver: zodResolver(PasswordEntryFormValidator, {
      error: messages.error,
    }),
    defaultValues: initialValues(entry),
    mode: 'onTouched',
  })
  const { closeRef, callbacks } = useFormDialogSubmit(form, ENTRY_FIELDS)

  const createMutation = usePasswordEntryCreateMutation({
    onSuccess: invalidatePasswords,
  })
  const updateMutation = usePasswordEntryUpdateMutation({
    onSuccess: invalidatePasswords,
  })
  const pending = createMutation.isPending || updateMutation.isPending

  function onValid(values: EntryFormValues): void {
    if (entry) {
      updateMutation.mutate(
        { channelId, entryId: entry._id, body: entryPayload(values) },
        callbacks(
          m.queue_passwords_entry_updated(),
          m.queue_passwords_entry_update_error(),
        ),
      )
      return
    }

    createMutation.mutate(
      { channelId, body: entryPayload(values) },
      callbacks(
        m.queue_passwords_entry_created(),
        m.queue_passwords_entry_create_error(),
      ),
    )
  }

  let submitLabel: string = m.queue_passwords_create_entry()
  if (isEdit) submitLabel = m.common_save()

  return (
    <form onSubmit={detached(form.handleSubmit(onValid))}>
      <DialogHeader>
        <DialogTitle>
          {isEdit && m.queue_entry_dialog_edit_password()}
          {!isEdit && m.queue_entry_dialog_new_password()}
        </DialogTitle>
        <DialogDescription>
          {m.queue_entry_dialog_secret_encrypted_before_being_saved()}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        {/* The prefix makes each field `id` (`entry-title`...). */}
        <FieldIdPrefixProvider value="entry-">
          <FieldGroup>
            <AppField
              name="title"
              control={form.control}
            >
              <FieldText
                label={m.common_title()}
                placeholder={m.queue_entry_dialog_e_g_aws_console()}
                testId="entry-title-input"
              />
            </AppField>

            <AppField
              name="username"
              control={form.control}
            >
              <FieldText
                label={m.queue_entry_dialog_user_login()}
                placeholder={m.common_optional()}
                autoComplete="off"
                testId="entry-username-input"
              />
            </AppField>

            <AppField
              name="url"
              control={form.control}
            >
              <FieldText
                label="URL"
                placeholder={m.queue_entry_dialog_optional_https()}
                autoComplete="off"
                testId="entry-url-input"
              />
            </AppField>

            <AppField
              name="secret"
              control={form.control}
            >
              <EntrySecretInput
                onGenerate={() => {
                  form.setValue('secret', generatePassword(), {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }}
              />
            </AppField>

            <AppField
              name="notes"
              control={form.control}
            >
              <FieldTextarea
                label={m.queue_entry_dialog_notes()}
                placeholder={m.queue_entry_dialog_optional_also_encrypted()}
                rows={3}
                testId="entry-notes-input"
              />
            </AppField>
          </FieldGroup>
        </FieldIdPrefixProvider>
      </div>

      <FormDialogFooter
        closeRef={closeRef}
        pending={pending}
        submitLabel={submitLabel}
      />
    </form>
  )
}

/** The secret, hidden by default, with reveal and "generate a strong one". */
function EntrySecretInput({
  onGenerate,
}: {
  readonly onGenerate: () => void
}): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('EntrySecretInput')
  const [reveal, setReveal] = React.useState(false)

  let secretInputType: 'text' | 'password' = 'password'
  if (reveal) secretInputType = 'text'
  let revealTitle: string = m.queue_passwords_reveal()
  if (reveal) revealTitle = m.queue_passwords_hide()

  const { ref: inputRef } = field
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={field.name}>{m.common_password()}</FieldLabel>
      <InputGroup>
        <InputGroupInput
          ref={inputRef}
          name={field.name}
          value={field.value}
          onBlur={field.onBlur}
          onChange={(event) => field.onChange(event.target.value)}
          id={field.name}
          type={secretInputType}
          autoComplete="new-password"
          className="font-mono"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            title={revealTitle}
            aria-label={revealTitle}
            aria-pressed={reveal}
            onClick={() => setReveal((r) => !r)}
          >
            {reveal && <EyeSlashIcon />}
            {!reveal && <EyeIcon />}
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            title={m.queue_entry_dialog_generate_strong_password()}
            aria-label={m.queue_entry_dialog_generate_strong_password()}
            onClick={() => {
              onGenerate()
              setReveal(true)
            }}
          >
            <ArrowsClockwiseIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
