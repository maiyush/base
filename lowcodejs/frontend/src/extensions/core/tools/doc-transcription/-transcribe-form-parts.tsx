import { FileTextIcon, TextTIcon, XIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import { Field, FieldLabel, FieldTitle } from '#/components/ui/field'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from '#/components/ui/item'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import type { DocumentType } from '#/integrations/tanstack-query/queries/extensions/core'
import { cn } from '#/lib/cn'
import { toSelectItems } from '#/lib/combobox-search'
import { m } from '#/paraglide/messages.js'

type DocumentTypeSelectProps = {
  id: string
  placeholder: string
  documentTypes: Array<DocumentType>
  value: string
  onValueChange: (value: string) => void
}

/** The transcription "Tipo de documento". The same in the tab and in the slot dialog. */
export function DocumentTypeSelect({
  id,
  placeholder,
  documentTypes,
  value,
  onValueChange,
}: DocumentTypeSelectProps): React.JSX.Element {
  return (
    <Field>
      <FieldLabel htmlFor={id}>
        {m.doc_transcription_transcribe_form_parts_document_type()}
      </FieldLabel>
      <Select
        items={toSelectItems(
          documentTypes,
          (dt) => dt.id,
          (dt) => dt.name,
        )}
        value={value}
        onValueChange={onValueChange}
      >
        <SelectTrigger id={id}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent />
      </Select>
    </Field>
  )
}

/** The submit body: the chosen type and the file, in multipart. */
export function transcribeFormData(
  documentTypeId: string,
  file: File,
): FormData {
  const formData = new FormData()
  formData.append('documentTypeId', documentTypeId)
  formData.append('file', file)
  return formData
}

const ACCEPTED_MIMETYPES = 'image/jpeg,image/png,image/webp,application/pdf'

type DocumentFilePickerProps = {
  id: string
  file: File | null
  /** `null` when removing the chosen file. */
  onFileChange: (file: File | null) => void
  /** The click area text. */
  label: string
  className?: string
}

/**
 * The transcription "Arquivo": the click area while nothing was chosen, and
 * the file with the remove button afterwards. The same in the tab and in the slot dialog.
 */
export function DocumentFilePicker({
  id,
  file,
  onFileChange,
  label,
  className,
}: DocumentFilePickerProps): React.JSX.Element {
  return (
    <Field>
      <FieldTitle>
        {m.doc_transcription_transcribe_form_parts_file()}
      </FieldTitle>
      {file && (
        <Item
          variant="outline"
          size="sm"
        >
          <ItemMedia
            variant="icon"
            className="text-muted-foreground"
          >
            <FileTextIcon />
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="w-full truncate font-normal">
              {file.name}
            </ItemTitle>
          </ItemContent>
          <ItemActions>
            <Button
              aria-label={m.doc_transcription_transcribe_form_parts_remove_file()}
              type="button"
              variant="ghost"
              size="icon-xs"
              className="cursor-pointer"
              onClick={() => onFileChange(null)}
            >
              <XIcon />
            </Button>
          </ItemActions>
        </Item>
      )}
      {/* Without a file the input remounts empty: there is no stale value to clear. */}
      {!file && (
        <div>
          <input
            type="file"
            accept={ACCEPTED_MIMETYPES}
            onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
            // `sr-only`, and not `hidden`: `display: none` takes the input out of the Tab
            // order, and without a mouse there was no way to choose the file. Focus
            // shows on the label, through `peer`.
            className="peer sr-only"
            id={id}
          />
          <label
            htmlFor={id}
            className={cn(
              'peer-focus-visible:ring-2 peer-focus-visible:ring-ring flex cursor-pointer items-center justify-center rounded-md border-2 border-dashed px-4 py-6 text-sm text-muted-foreground hover:border-primary hover:text-foreground transition-colors',
              className,
            )}
          >
            {label}
          </label>
        </div>
      )}
    </Field>
  )
}

type SubmitHintProps = {
  id: string
  hasDocumentType: boolean
  hasFile: boolean
}

/**
 * Why "Transcrever" is disabled. A disabled button gets neither
 * hover nor focus, so a tooltip does not work: the reason is written below it
 * and tied through `aria-describedby`. With nothing missing, it does not render.
 */
export function SubmitHint({
  id,
  hasDocumentType,
  hasFile,
}: SubmitHintProps): React.JSX.Element | null {
  let hint: string | null = null
  if (!hasDocumentType && !hasFile) hint = m.doc_transcription_hint_both()
  if (!hasDocumentType && hasFile) hint = m.doc_transcription_hint_type()
  if (hasDocumentType && !hasFile) hint = m.doc_transcription_hint_file()

  if (!hint) return null

  return (
    <p
      id={id}
      className="text-xs text-muted-foreground"
      data-testid="doc-transcription-submit-hint"
    >
      {hint}
    </p>
  )
}

/** The content of the "Transcrever" button, with the spinner while submitting. */
export function TranscribeLabel({
  pending,
}: {
  pending: boolean
}): React.JSX.Element {
  if (pending) {
    return (
      <React.Fragment>
        <Spinner data-icon="inline-start" />
        {m.doc_transcription_transcribe_form_parts_transcribing()}
      </React.Fragment>
    )
  }
  return (
    <React.Fragment>
      <TextTIcon data-icon="inline-start" />
      {m.doc_transcription_transcribe_form_parts_transcribe()}
    </React.Fragment>
  )
}
