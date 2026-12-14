import { zodResolver } from '@hookform/resolvers/zod'
import { PlusIcon, TrashIcon } from '@phosphor-icons/react'
import React from 'react'
import { useFieldArray, useForm } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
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
import {
  Field,
  FieldError,
  FieldGroup,
  FieldTitle,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import {
  FieldIdPrefixProvider,
  useFieldValidation,
} from '#/integrations/react-hook-form/use-field-validation'
import type {
  DocResponseField,
  DocumentType,
} from '#/integrations/tanstack-query/queries/extensions/core'
import type { DialogHandle } from '#/lib/dialog-handle'
import { slugify } from '#/lib/field-slug'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { guardSubmit } from '#/lib/form-errors'
import { screenMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer, Merge } from '@lowcodejs/shared'
import {
  DocTranscriptionUpdateConfigValidator,
  requiredText,
} from '@lowcodejs/shared'

type Props = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    initial?: DocumentType | null
    onSave: (docType: DocumentType) => void
    isSaving?: boolean
    closeRef?: React.RefObject<HTMLButtonElement | null>
    /** Who opens it without a click (new/edit through the card). See `lib/dialog-handle`. */
    handle?: DialogHandle
  }
>

/**
 * What the document type dialog edits: an item of `documentTypes` from
 * `DocTranscriptionUpdateConfigValidator`. Stricter than the server only in
 * `trim` on the name (a spaces-only name does not pass); the blank description
 * is `null`.
 */
export const DocumentTypeFormValidator =
  DocTranscriptionUpdateConfigValidator.shape.documentTypes
    .unwrap()
    .element.extend({
      name: requiredText(),
      description: FormSchema.nullableText(2048).optional(),
    })

type DocumentTypeValues = Infer<typeof DocumentTypeFormValidator>

/**
 * The short text that fits in the response fields grid, and what the screen already
 * said about the name and the empty list.
 */
const DOCUMENT_TYPE_MESSAGES = screenMessages({
  'name.required': m.doc_transcription_validation_name_required,
  'name.minLength': m.doc_transcription_validation_name_required,
  'responseFields.array.minLength':
    m.doc_transcription_validation_response_fields_min,
  'responseFields.*.key.required': m.doc_transcription_validation_required,
  'responseFields.*.key.minLength': m.doc_transcription_validation_required,
  'responseFields.*.key.regex': m.doc_transcription_validation_slug_invalid,
  'responseFields.*.label.required': m.doc_transcription_validation_required,
  'responseFields.*.label.minLength': m.doc_transcription_validation_required,
})

const FIELD_TYPES: Array<{
  value: DocResponseField['type']
  label: string
}> = [
  {
    value: 'string',
    get label(): string {
      return m.editor_toolbar_text_style()
    },
  },
  {
    value: 'date',
    get label(): string {
      return m.common_date()
    },
  },
  {
    value: 'number',
    get label(): string {
      return m.doc_transcription_type_number()
    },
  },
  {
    value: 'boolean',
    get label(): string {
      return m.doc_transcription_type_boolean()
    },
  },
]

export function DocumentTypeForm({
  ref,
  initial,
  onSave,
  isSaving,
  closeRef,
  handle,
  ...rest
}: Props): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {/* With `handle` and without `render` there is no trigger: no bare button. */}
      {(!handle || rest.render) && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Inner part mounted only when open: the form is born from `initial`. */}
        <DocumentTypeFormContent
          initial={initial}
          onSave={onSave}
          isSaving={isSaving}
          closeRef={closeRef}
        />
      </DialogContent>
    </Dialog>
  )
}

function DocumentTypeFormContent({
  initial,
  onSave,
  isSaving,
  closeRef,
}: Pick<
  Props,
  'initial' | 'onSave' | 'isSaving' | 'closeRef'
>): React.JSX.Element {
  const form = useForm<DocumentTypeValues>({
    resolver: zodResolver(DocumentTypeFormValidator, {
      error: DOCUMENT_TYPE_MESSAGES.error,
    }),
    defaultValues: {
      id: initial?.id ?? '',
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      responseFields: initial?.responseFields ?? [],
    },
    // The screen always showed what is missing while typing, and Save only
    // enables with the complete type.
    mode: 'onChange',
  })
  const responseFields = useFieldArray({
    control: form.control,
    name: 'responseFields',
  })

  // What is missing shows right on opening (name and at least one field), as before:
  // the resolver only runs when someone asks, and nobody has typed anything yet.
  React.useEffect(() => {
    void form.trigger()
  }, [form])

  function onValid(values: DocumentTypeValues): void {
    onSave({
      id: values.id,
      name: values.name,
      description: values.description ?? null,
      responseFields: values.responseFields,
    })
  }

  const listError =
    form.formState.errors.responseFields?.root?.message ??
    form.formState.errors.responseFields?.message

  return (
    <form
      className="contents"
      noValidate
      onSubmit={guardSubmit(form.handleSubmit(onValid))}
    >
      <DialogHeader>
        <DialogTitle>
          {initial &&
            m.doc_transcription_document_type_form_edit_document_type()}
          {!initial &&
            m.doc_transcription_document_type_form_new_document_type()}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {m.doc_transcription_document_type_form_configure_document_type_fields()}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        <FieldGroup className="gap-4">
          <FieldIdPrefixProvider value="document-type-">
            <AppField
              name="name"
              control={form.control}
            >
              <FieldText
                slot="document-type-name"
                label={m.common_name()}
                placeholder={m.doc_transcription_document_type_form_e_g_drivers_license_proof()}
                onChangeTransform={(value) => {
                  // The id is born from the name and does not change afterwards: it is the key the
                  // transcription writes.
                  if (!initial) {
                    form.setValue('id', slugify(value), {
                      shouldValidate: true,
                    })
                  }
                  return value
                }}
              />
            </AppField>
          </FieldIdPrefixProvider>

          <FieldIdPrefixProvider value="document-type-">
            <AppField
              name="description"
              control={form.control}
            >
              <FieldText
                slot="document-type-description"
                label={m.doc_transcription_document_type_form_description_optional()}
                placeholder={m.doc_transcription_document_type_form_short_description_document_type()}
              />
            </AppField>
          </FieldIdPrefixProvider>

          <div>
            <div className="flex items-center justify-between mb-2">
              <FieldTitle className="mb-0">
                {m.doc_transcription_document_type_form_response_fields()}
              </FieldTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  responseFields.append({ key: '', label: '', type: 'string' })
                  // A new field is already born flagging what is missing, like the others.
                  void form.trigger('responseFields')
                }}
                className="cursor-pointer"
              >
                <PlusIcon data-icon="inline-start" />
                {m.doc_transcription_document_type_form_add_field()}
              </Button>
            </div>

            {listError && responseFields.fields.length === 0 && (
              <FieldError className="mb-2">{listError}</FieldError>
            )}

            <div className="flex flex-col gap-2">
              {responseFields.fields.map((item, i) => (
                <div
                  key={item.id}
                  className="grid grid-cols-[1fr_1fr_auto_auto] gap-2 items-start"
                >
                  <AppField
                    name={`responseFields.${i}.key`}
                    control={form.control}
                  >
                    <ResponseFieldInput
                      label={m.doc_transcription_document_type_form_key_field({
                        value: i + 1,
                      })}
                      placeholder="chave_api"
                      className="font-mono text-xs h-8"
                      toValue={(value) =>
                        value.toLowerCase().replace(/\s/g, '_')
                      }
                    />
                  </AppField>

                  <AppField
                    name={`responseFields.${i}.label`}
                    control={form.control}
                  >
                    <ResponseFieldInput
                      label={m.doc_transcription_document_type_form_label_field(
                        { value: i + 1 },
                      )}
                      placeholder={m.doc_transcription_document_type_form_label()}
                      className="text-xs h-8"
                    />
                  </AppField>

                  <AppField
                    name={`responseFields.${i}.type`}
                    control={form.control}
                  >
                    <ResponseTypeInput
                      label={m.doc_transcription_document_type_form_type_field({
                        value: i + 1,
                      })}
                    />
                  </AppField>

                  <Button
                    aria-label={m.doc_transcription_document_type_form_remove_field()}
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                    onClick={() => {
                      responseFields.remove(i)
                      void form.trigger('responseFields')
                    }}
                  >
                    <TrashIcon />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </FieldGroup>
      </div>

      <DialogFooter>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
        <Button
          type="submit"
          disabled={!form.formState.isValid || isSaving}
          className="cursor-pointer"
        >
          {isSaving && <Spinner data-icon="inline-start" />}
          {m.common_save()}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** One cell of a response field row (key or label), named by `aria-label`. */
function ResponseFieldInput({
  label,
  placeholder,
  className,
  toValue,
}: {
  readonly label: string
  readonly placeholder: string
  readonly className: string
  /** Normalizes what is typed (the key has no spaces nor capitals). */
  readonly toValue?: (value: string) => string
}): React.JSX.Element {
  const { field, isInvalid, errors } =
    useFieldValidation<string>('ResponseFieldInput')
  const { ref: inputRef } = field
  return (
    <Field
      data-invalid={isInvalid}
      className="gap-0.5"
    >
      <Input
        ref={inputRef}
        name={field.name}
        value={field.value}
        onBlur={field.onBlur}
        onChange={(e) => {
          let value = e.target.value
          if (toValue) value = toValue(value)
          field.onChange(value)
        }}
        aria-label={label}
        {...invalidProps(isInvalid, field.name)}
        placeholder={placeholder}
        className={className}
      />
      {isInvalid && (
        <FieldError
          id={errorId(field.name)}
          className="text-xs"
          errors={errors}
        />
      )}
    </Field>
  )
}

/** The type of a response field row. */
function ResponseTypeInput({
  label,
}: {
  readonly label: string
}): React.JSX.Element {
  const { field } = useFieldValidation<string>('ResponseTypeInput')
  return (
    <Select
      items={FIELD_TYPES}
      value={field.value}
      onValueChange={(v) => {
        const match = FIELD_TYPES.find((ft) => ft.value === v)
        if (match) field.onChange(match.value)
      }}
    >
      <SelectTrigger
        className="w-27.5 h-8 text-xs"
        aria-label={label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent />
    </Select>
  )
}
