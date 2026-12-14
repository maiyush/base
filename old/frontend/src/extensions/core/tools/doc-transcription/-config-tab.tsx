import {
  CaretDownIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '#/components/ui/item'
import { ScrollArea } from '#/components/ui/scroll-area'
import { Spinner } from '#/components/ui/spinner'
import {
  useDismissableDialog,
  useRequestedTarget,
} from '#/hooks/use-open-on-request'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useDocTranscriptionConfigUpdateMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { docTranscriptionConfigQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import type { DocumentType } from '#/integrations/tanstack-query/queries/extensions/core'
import { cn } from '#/lib/cn'
import { createDialogHandle } from '#/lib/dialog-handle'
import type { DialogHandle } from '#/lib/dialog-handle'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { DocumentTypeForm } from './-document-type-form'

type OpenAIModel = {
  id: string
  label: string
  group: string
  inputPer1M: string
  outputPer1M: string
}

/**
 * It is not the `LLM_MODEL_OPTIONS[OPENAI]` from `lib/ai-llm-providers` on purpose:
 * that list is the chat assistant's (text models with tool calling);
 * this one is the vision models that read the document image, with price per
 * 1M tokens and group for the picker; it includes the reasoning ones (o-series) and
 * GPT-4o, and leaves out variants the chat offers. A single list
 * would offer each screen models it does not use.
 */
const OPENAI_MODELS: ReadonlyArray<OpenAIModel> = [
  // GPT-5.5
  {
    id: 'gpt-5.5',
    label: 'GPT-5.5',
    group: 'GPT-5.5',
    inputPer1M: '$5.00',
    outputPer1M: '$30.00',
  },
  // GPT-5.4
  {
    id: 'gpt-5.4',
    label: 'GPT-5.4',
    group: 'GPT-5.4',
    inputPer1M: '$2.50',
    outputPer1M: '$15.00',
  },
  {
    id: 'gpt-5.4-mini',
    label: 'GPT-5.4 Mini',
    group: 'GPT-5.4',
    inputPer1M: '$0.75',
    outputPer1M: '$4.50',
  },
  {
    id: 'gpt-5.4-nano',
    label: 'GPT-5.4 Nano',
    group: 'GPT-5.4',
    inputPer1M: '$0.20',
    outputPer1M: '$1.25',
  },
  // GPT-5.2
  {
    id: 'gpt-5.2',
    label: 'GPT-5.2',
    group: 'GPT-5.2',
    inputPer1M: '$0.88',
    outputPer1M: '$7.00',
  },
  // GPT-5.1
  {
    id: 'gpt-5.1',
    label: 'GPT-5.1',
    group: 'GPT-5.1',
    inputPer1M: '$0.63',
    outputPer1M: '$5.00',
  },
  // GPT-5
  {
    id: 'gpt-5',
    label: 'GPT-5',
    group: 'GPT-5',
    inputPer1M: '$1.25',
    outputPer1M: '$10.00',
  },
  {
    id: 'gpt-5-nano',
    label: 'GPT-5 Nano',
    group: 'GPT-5',
    inputPer1M: '$0.05',
    outputPer1M: '$0.40',
  },
  // GPT-4.1
  {
    id: 'gpt-4.1',
    label: 'GPT-4.1',
    group: 'GPT-4.1',
    inputPer1M: '$2.00',
    outputPer1M: '$8.00',
  },
  {
    id: 'gpt-4.1-nano',
    label: 'GPT-4.1 Nano',
    group: 'GPT-4.1',
    inputPer1M: '$0.10',
    outputPer1M: '$0.40',
  },
  // GPT-4o
  {
    id: 'gpt-4o',
    label: 'GPT-4o',
    group: 'GPT-4o',
    inputPer1M: '$2.50',
    outputPer1M: '$10.00',
  },
  // Reasoning
  {
    id: 'o4-mini',
    label: 'o4 Mini',
    group: 'Reasoning',
    inputPer1M: '$0.55',
    outputPer1M: '$2.20',
  },
  {
    id: 'o3',
    label: 'o3',
    group: 'Reasoning',
    inputPer1M: '$2.00',
    outputPer1M: '$8.00',
  },
  {
    id: 'o3-mini',
    label: 'o3 Mini',
    group: 'Reasoning',
    inputPer1M: '$1.10',
    outputPer1M: '$4.40',
  },
  {
    id: 'o1',
    label: 'o1',
    group: 'Reasoning',
    inputPer1M: '$15.00',
    outputPer1M: '$60.00',
  },
]

const GROUPS = Array.from(new Set(OPENAI_MODELS.map((model) => model.group)))

type ModelPickerDialogProps = Merge<
  Omit<React.ComponentProps<typeof DialogTrigger>, 'onSelect'>,
  {
    value: string
    onSelect: (id: string) => void
  }
>

function ModelPickerDialog({
  ref,
  value,
  onSelect,
  ...rest
}: ModelPickerDialogProps): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger
        {...rest}
        ref={ref}
      />
      <DialogContent className="sm:max-w-2xl max-h-dialog flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogTitle>{m.doc_transcription_select_openai_model()}</DialogTitle>
          <DialogDescription className="sr-only">
            {m.doc_transcription_choose_openai_model_used_transcribe()}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-5 px-6 py-4">
            {/* Default */}
            <DialogClose
              type="button"
              aria-pressed={!value}
              onClick={() => onSelect('')}
              className="w-full text-left rounded-lg border border-border px-4 py-3 transition-colors cursor-pointer hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:ring-1 aria-pressed:ring-primary aria-pressed:hover:bg-primary/5"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">
                  {m.doc_transcription_server_default()}
                </span>
                {!value && <span className="size-2 rounded-full bg-primary" />}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {m.doc_transcription_uses()}{' '}
                <span className="font-mono">OPENAI_MODEL</span>{' '}
                {m.doc_transcription_configured_api()}
              </p>
            </DialogClose>

            {/* Groups */}
            {GROUPS.map((group) => (
              <div key={group}>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  {group}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {OPENAI_MODELS.filter((model) => model.group === group).map(
                    (model) => (
                      <DialogClose
                        key={model.id}
                        type="button"
                        aria-pressed={value === model.id}
                        onClick={() => onSelect(model.id)}
                        className="text-left rounded-lg border border-border px-3 py-2.5 transition-colors cursor-pointer hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:ring-1 aria-pressed:ring-primary aria-pressed:hover:bg-primary/5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-medium text-sm leading-tight">
                            {model.label}
                          </span>
                          {value === model.id && (
                            <span className="size-2 rounded-full bg-primary shrink-0" />
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
                          {model.id}
                        </div>
                        <div className="flex gap-2 text-[11px] text-muted-foreground mt-1">
                          <span title={m.doc_transcription_input_2()}>
                            {m.doc_transcription_input({
                              inputPer1M: model.inputPer1M,
                            })}
                          </span>
                          <span title={m.doc_transcription_output_2()}>
                            {m.doc_transcription_output({
                              outputPer1M: model.outputPer1M,
                            })}
                          </span>
                          <span className="text-[10px] opacity-60">
                            {m.doc_transcription_1m_tokens()}
                          </span>
                        </div>
                      </DialogClose>
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

/** What the field says while empty: if a key is already saved, leaving it empty keeps it. */
function apiKeyPlaceholder(configured: boolean): string {
  if (configured) return m.doc_transcription_api_key_saved_placeholder()
  return m.doc_transcription_api_key_placeholder()
}

export function ConfigTab(): React.JSX.Element {
  const { data: config } = useSuspenseQuery(
    docTranscriptionConfigQueryOptions(),
  )

  const [apiUrl, setApiUrl] = React.useState(config.apiUrl ?? '')
  // Always starts empty: the saved key does not come back from the server. Empty on submit
  // keeps the one that is there.
  const [apiKey, setApiKey] = React.useState('')
  const [model, setModel] = React.useState(config.model ?? '')
  // Handle, and not `ref.click()`: the form remounts (`key={nonce}`) in the same
  // commit and the trigger would not have a handler yet (see lib/dialog-handle).
  // Target `null` = new type.
  const formRequest = useRequestedTarget<DocumentType | null, DialogHandle>(
    createDialogHandle,
  )
  const formDialog = useDismissableDialog()

  const update = useDocTranscriptionConfigUpdateMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['docTranscriptionConfig']])
      // The key is write-only: once saved the field goes back to empty, and the
      // placeholder ("Chave salva") is what says it exists.
      setApiKey('')
      toast.success(m.doc_transcription_setting_saved())
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_doc_transcription_error_saving_settings(),
      })
    },
  })

  function saveConnection(): void {
    const payload: { apiUrl: string | null; apiKey?: string; model?: string } =
      {
        apiUrl: apiUrl.trim() || null,
      }
    if (apiKey.trim()) payload.apiKey = apiKey.trim()
    if (model.trim()) payload.model = model.trim()
    update.mutate(payload)
  }

  function handleSaveDocType(docType: DocumentType): void {
    const current = config.documentTypes
    const exists = current.find((dt) => dt.id === docType.id)

    let updated: Array<DocumentType>
    if (exists) {
      updated = current.map((dt) => {
        if (dt.id === docType.id) return docType
        return dt
      })
    } else {
      updated = [...current, docType]
    }

    update.mutate(
      { documentTypes: updated },
      {
        onSuccess() {
          formDialog.close()
          toast.success(m.doc_transcription_document_type_saved())
        },
      },
    )
  }

  function handleDeleteDocType(id: string, close: () => void): void {
    const updated = config.documentTypes.filter((dt) => dt.id !== id)
    update.mutate(
      { documentTypes: updated },
      {
        onSuccess() {
          close()
          toast.success(m.doc_transcription_document_type_removed())
        },
      },
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {m.doc_transcription_api_connection()}
          </CardTitle>
          <CardDescription>
            {m.doc_transcription_endpoint_authentication_key_transcription_api()}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="doc-transcription-api-url">
                {m.doc_transcription_api_url()}
              </FieldLabel>
              <Input
                id="doc-transcription-api-url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://api.exemplo.com/api/v1/internal/transcribe"
                type="url"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="doc-transcription-api-key">
                {m.doc_transcription_api_key()}
              </FieldLabel>
              <Input
                id="doc-transcription-api-key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={apiKeyPlaceholder(config.apiKeyConfigured)}
                type="password"
                autoComplete="off"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="doc-transcription-model">
                {m.doc_transcription_openai_model()}
              </FieldLabel>
              <ModelPickerDialog
                render={
                  <Button
                    id="doc-transcription-model"
                    type="button"
                    variant="outline"
                    className="h-9 w-full justify-between rounded-md px-3 font-normal"
                  />
                }
                value={model}
                onSelect={setModel}
              >
                <span
                  className={cn(
                    model && 'font-mono',
                    !model && 'text-muted-foreground',
                  )}
                >
                  {model &&
                    (OPENAI_MODELS.find((option) => option.id === model)
                      ?.label ??
                      model)}
                  {!model && m.doc_transcription_server_default()}
                </span>
                <CaretDownIcon
                  data-icon="inline-end"
                  className="text-muted-foreground"
                />
              </ModelPickerDialog>
              {model && (
                <FieldDescription className="text-xs font-mono">
                  {model}
                </FieldDescription>
              )}
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button
            type="button"
            onClick={saveConnection}
            disabled={update.status === 'pending'}
            className="cursor-pointer"
          >
            {update.status === 'pending' && (
              <Spinner data-icon="inline-start" />
            )}
            {m.common_save()}
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {m.doc_transcription_document_types()}
          </CardTitle>
          <CardDescription>
            {m.doc_transcription_configure_document_types_fields_expected()}
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => formRequest.request(null)}
              className="cursor-pointer"
            >
              <PlusIcon data-icon="inline-start" />
              {m.doc_transcription_new_type()}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {config.documentTypes.length === 0 && (
            <Empty className="py-6">
              <EmptyHeader>
                <EmptyTitle>
                  {m.doc_transcription_no_type_configured()}
                </EmptyTitle>
                <EmptyDescription>
                  {m.doc_transcription_add_least_one_document_type()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {config.documentTypes.length > 0 && (
            <ItemGroup className="gap-3">
              {config.documentTypes.map((dt) => (
                <Item
                  key={dt.id}
                  variant="outline"
                  className="items-start"
                >
                  <ItemContent className="min-w-0">
                    {/* Name and badges wrap to the line below on mobile,
                        instead of squeezing the name word by word. */}
                    <ItemTitle className="line-clamp-none flex-wrap">
                      {dt.name}
                      <Badge
                        variant="secondary"
                        className="font-mono"
                      >
                        {dt.id}
                      </Badge>
                      <Badge variant="outline">
                        {m.doc_transcription_config_tab_fields_count({
                          count: dt.responseFields.length,
                        })}
                      </Badge>
                    </ItemTitle>
                    {dt.description && (
                      <ItemDescription className="text-xs">
                        {dt.description}
                      </ItemDescription>
                    )}
                  </ItemContent>
                  <ItemActions className="gap-1">
                    <Button
                      aria-label={m.doc_transcription_edit_document_type()}
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="cursor-pointer"
                      onClick={() => formRequest.request(dt)}
                    >
                      <PencilSimpleIcon />
                    </Button>
                    <ConfirmDialog
                      isPending={update.status === 'pending'}
                      onConfirm={(close) => handleDeleteDocType(dt.id, close)}
                      render={
                        <Button
                          aria-label={m.doc_transcription_delete_document_type()}
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="cursor-pointer text-muted-foreground hover:text-destructive"
                          disabled={update.status === 'pending'}
                        >
                          <TrashIcon />
                        </Button>
                      }
                    >
                      <ConfirmDialogHeader>
                        <ConfirmDialogTitle>
                          {m.doc_transcription_remove_document_type({
                            name: dt.name,
                          })}
                        </ConfirmDialogTitle>
                        <ConfirmDialogDescription>
                          {m.doc_transcription_type_leaves_transcription_settings()}
                        </ConfirmDialogDescription>
                      </ConfirmDialogHeader>
                      <ConfirmDialogFooter>
                        <ConfirmDialogCancel />
                        <ConfirmDialogConfirm>
                          {m.common_remove()}
                        </ConfirmDialogConfirm>
                      </ConfirmDialogFooter>
                    </ConfirmDialog>
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}
        </CardContent>
      </Card>

      <DocumentTypeForm
        key={formRequest.target?.nonce ?? 0}
        handle={formRequest.handle}
        initial={formRequest.target?.item ?? null}
        onSave={handleSaveDocType}
        isSaving={update.status === 'pending'}
        closeRef={formDialog.closeRef}
      />
    </div>
  )
}
