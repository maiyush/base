import { TextTIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription } from '#/components/ui/alert'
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
import { FieldGroup } from '#/components/ui/field'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { useDocTranscriptionTranscribeMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { docTranscriptionConfigQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

import {
  DocumentFilePicker,
  DocumentTypeSelect,
  SubmitHint,
  TranscribeLabel,
  transcribeFormData,
} from './-transcribe-form-parts'

type Props = {
  onFillFields?: (data: Record<string, string | null>) => void
}

export function FillButton({ onFillFields }: Props): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-2 cursor-pointer"
          />
        }
      >
        <TextTIcon data-icon="inline-start" />
        {m.doc_transcription_fill_button_transcribe_document()}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <FillDialogBody onFillFields={onFillFields} />
      </DialogContent>
    </Dialog>
  )
}

// Body mounted only when the Dialog opens (Base UI mounts the content on
// open): `documentTypeId` and `file` are born empty and reset on close, without
// an effect.
function FillDialogBody({ onFillFields }: Props): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const [documentTypeId, setDocumentTypeId] = React.useState('')
  const [file, setFile] = React.useState<File | null>(null)

  const { data: config } = useSuspenseQuery(
    docTranscriptionConfigQueryOptions(),
  )

  const transcribe = useDocTranscriptionTranscribeMutation({
    onSuccess(result) {
      if (onFillFields) {
        const data: Record<string, string | null> = Object.fromEntries(
          result.fields.map((f) => {
            let value: string | null = null
            if (f.value !== null && f.value !== undefined) {
              value = String(f.value)
            }
            return [f.key, value]
          }),
        )
        onFillFields(data)
        toast.success(m.doc_transcription_fill_button_filled_fields(), {
          description: m.doc_transcription_fill_button_fields_filled({
            count: result.fields.filter((f) => f.value !== null).length,
          }),
        })
      }
      close()
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_fill_button_error_transcribing_document(),
        codes: {
          API_NOT_CONFIGURED:
            m.feedback_fill_button_configure_api_url_tools_document(),
          API_KEY_NOT_CONFIGURED:
            m.feedback_fill_button_configure_api_key_tools_document(),
          DOCUMENT_TYPE_NOT_FOUND:
            m.feedback_fill_button_invalid_document_type(),
          TRANSCRIPTION_API_ERROR:
            m.feedback_fill_button_transcription_api_returned_error(),
          TRANSCRIPTION_API_UNREACHABLE:
            m.feedback_fill_button_could_not_connect_api(),
          TRANSCRIPTION_API_INVALID_RESPONSE:
            m.feedback_fill_button_api_answered_unexpected_format_check(),
          API_URL_REJECTED:
            m.feedback_fill_button_api_url_not_allowed_destination(),
        },
      })
    },
  })

  function handleSubmit(): void {
    if (!file || !documentTypeId) return
    transcribe.mutate(transcribeFormData(documentTypeId, file))
  }

  // `apiKey` **no longer arrives here**: the config is write-only on the backend, and
  // asking for the credential only to know whether it exists was the reason it came out in the
  // response. `apiUrl` says the same thing and is not a secret; if the key is missing, the
  // submit itself comes back `API_KEY_NOT_CONFIGURED`, which already has a message above.
  const noConfig = !config.apiUrl
  const noTypes = config.documentTypes.length === 0
  const isPending = transcribe.status === 'pending'

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>
          {m.doc_transcription_fill_button_transcribe_document()}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {m.doc_transcription_fill_button_upload_document_choose_type_transcribe()}
        </DialogDescription>
      </DialogHeader>

      <div className="grid flex-1 auto-rows-min gap-6">
        {noConfig && (
          <Alert variant="destructive">
            <AlertDescription>
              {m.doc_transcription_fill_button_extension_not_configured_go()}{' '}
              <strong>
                {m.doc_transcription_fill_button_tools_document_transcription_settings(
                  { value: '>' },
                )}
              </strong>
              .
            </AlertDescription>
          </Alert>
        )}

        {!noConfig && noTypes && (
          <Alert variant="destructive">
            <AlertDescription>
              {m.doc_transcription_fill_button_no_document_type_configured_go()}{' '}
              <strong>
                {m.doc_transcription_fill_button_tools_document_transcription_settings(
                  { value: '>' },
                )}
              </strong>
              .
            </AlertDescription>
          </Alert>
        )}

        {!noConfig && !noTypes && (
          <FieldGroup className="gap-4">
            <DocumentTypeSelect
              id="dt-fill-document-type"
              placeholder={m.doc_transcription_fill_button_select()}
              documentTypes={config.documentTypes}
              value={documentTypeId}
              onValueChange={setDocumentTypeId}
            />

            <DocumentFilePicker
              id="dt-fill-upload"
              file={file}
              onFileChange={setFile}
              label={m.doc_transcription_fill_button_click_select_pdf_jpg_png()}
              className="py-5"
            />
          </FieldGroup>
        )}

        {!noConfig && !noTypes && (
          <SubmitHint
            id="dt-fill-submit-hint"
            hasDocumentType={Boolean(documentTypeId)}
            hasFile={Boolean(file)}
          />
        )}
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
          type="button"
          onClick={handleSubmit}
          disabled={
            !file || !documentTypeId || isPending || noConfig || noTypes
          }
          aria-describedby="dt-fill-submit-hint"
          className="cursor-pointer"
        >
          <TranscribeLabel pending={isPending} />
        </Button>
      </DialogFooter>
    </React.Fragment>
  )
}
