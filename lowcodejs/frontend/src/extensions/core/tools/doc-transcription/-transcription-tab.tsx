import { useSuspenseQuery } from '@tanstack/react-query'
import React from 'react'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { FieldGroup } from '#/components/ui/field'
import type { TranscribeResult } from '#/integrations/tanstack-query/mutations/extensions/core'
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

function formatFieldValue(
  value: TranscribeResult['fields'][number]['value'],
  type: string,
): string {
  if (value === null || value === undefined) return m.common_not_provided()
  if (type === 'boolean') {
    if (value) return m.common_yes()
    return m.common_no()
  }
  return String(value)
}

export function TranscriptionTab(): React.JSX.Element {
  const { data: config } = useSuspenseQuery(
    docTranscriptionConfigQueryOptions(),
  )

  const [documentTypeId, setDocumentTypeId] = React.useState('')
  const [file, setFile] = React.useState<File | null>(null)
  const [result, setResult] = React.useState<TranscribeResult | null>(null)
  const [rawOpen, setRawOpen] = React.useState(false)

  const transcribe = useDocTranscriptionTranscribeMutation({
    onSuccess(data) {
      setResult(data)
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_doc_transcription_error_transcribing_document(),
        codes: {
          API_NOT_CONFIGURED:
            m.feedback_doc_transcription_configure_api_url_settings_before(),
          API_KEY_NOT_CONFIGURED:
            m.feedback_doc_transcription_configure_api_key_settings_before(),
          DOCUMENT_TYPE_NOT_FOUND:
            m.feedback_doc_transcription_invalid_document_type_reload_page(),
          TRANSCRIPTION_API_ERROR:
            m.feedback_doc_transcription_transcription_api_returned_error(),
          TRANSCRIPTION_API_UNREACHABLE:
            m.feedback_doc_transcription_could_not_connect_transcription_api(),
          TRANSCRIPTION_API_INVALID_RESPONSE:
            m.feedback_doc_transcription_transcription_api_answered(),
          API_URL_REJECTED:
            m.feedback_doc_transcription_api_url_not_allowed_destination(),
        },
      })
    },
  })

  const noDocTypes = config.documentTypes.length === 0
  const noApiUrl = !config.apiUrl

  function handleFileChange(selected: File | null): void {
    setFile(selected)
    setResult(null)
  }

  function handleSubmit(): void {
    if (!file || !documentTypeId) return
    transcribe.mutate(transcribeFormData(documentTypeId, file))
  }

  if (noApiUrl || noDocTypes) {
    return (
      <Empty className="py-12">
        <EmptyHeader>
          <EmptyTitle>{m.doc_transcription_incomplete_setup()}</EmptyTitle>
          <EmptyDescription>
            {noApiUrl && m.doc_transcription_configure_api_url_settings_tab()}
            {!noApiUrl && m.doc_transcription_add_least_one_document_type_2()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {m.doc_transcription_upload_document()}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-4">
            <DocumentTypeSelect
              id="dt-transcription-document-type"
              placeholder={m.doc_transcription_select_type()}
              documentTypes={config.documentTypes}
              value={documentTypeId}
              onValueChange={(v) => {
                setDocumentTypeId(v)
                setResult(null)
              }}
            />

            <DocumentFilePicker
              id="doc-upload"
              file={file}
              onFileChange={handleFileChange}
              label={m.doc_transcription_click_select_pdf_jpg_png()}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2">
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={
              !file || !documentTypeId || transcribe.status === 'pending'
            }
            aria-describedby="doc-submit-hint"
            className="w-full cursor-pointer"
          >
            <TranscribeLabel pending={transcribe.status === 'pending'} />
          </Button>
          <SubmitHint
            id="doc-submit-hint"
            hasDocumentType={Boolean(documentTypeId)}
            hasFile={Boolean(file)}
          />
        </CardFooter>
      </Card>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {m.doc_transcription_result()}
            </CardTitle>
            <CardAction>
              <Badge variant="secondary">{result.documentTypeName}</Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <DescriptionList className="gap-0 divide-y rounded-md border">
              {result.fields.map((f) => (
                <DescriptionItem
                  key={f.key}
                  label={f.label}
                  className="flex-row items-start gap-3 px-3 py-2.5 [&>dd]:flex-1 [&>dt]:w-36 [&>dt]:shrink-0 [&>dt]:pt-0.5 [&>dt]:text-xs [&>dt]:text-muted-foreground"
                >
                  <span className="flex items-start justify-between gap-3">
                    {formatFieldValue(f.value, f.type)}
                    <Badge
                      variant="outline"
                      className="font-mono"
                    >
                      {f.key}
                    </Badge>
                  </span>
                </DescriptionItem>
              ))}
            </DescriptionList>

            <Collapsible
              open={rawOpen}
              onOpenChange={setRawOpen}
            >
              <CollapsibleTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer text-muted-foreground"
                  />
                }
              >
                {rawOpen && m.doc_transcription_hide()}
                {!rawOpen && m.doc_transcription_view()}{' '}
                {m.doc_transcription_raw_response()}
              </CollapsibleTrigger>
              <CollapsibleContent>
                <pre className="mt-2 rounded-md bg-muted p-3 text-xs overflow-x-auto">
                  {JSON.stringify(result.raw, null, 2)}
                </pre>
              </CollapsibleContent>
            </Collapsible>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
