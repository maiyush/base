import { zodResolver } from '@hookform/resolvers/zod'
import { FlowArrowIcon, TextTIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { FieldText } from '#/components/common/dynamic-table'
import {
  FormShell,
  FormShellContent,
  FormShellDiscard,
  FormShellFooter,
  FormShellHeader,
  FormShellSubmit,
  FormShellTitle,
  useFormShellBack,
} from '#/components/common/form-shell'
import { buttonVariants } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldTitle,
} from '#/components/ui/field'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useBpmProcessCreateMutation,
  useBpmProcessUpdateMutation,
} from '#/integrations/tanstack-query/mutations/extensions/core'
import { bpmProcessQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import type { BpmProcess } from '#/integrations/tanstack-query/queries/extensions/core'
import { detached } from '#/lib/detached'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer } from '@lowcodejs/shared'
import { BpmProcessCreateValidator } from '@lowcodejs/shared'

import { BpmnEditor } from './-bpmn-editor'
import { EMPTY_DIAGRAM } from './-empty-diagram'
import { ROUTE_ID, readSearch, toView } from './-search'

type FormType = Infer<typeof BpmProcessCreateValidator>

const FORM_ID = 'bpm-process-form'
const FORM_FIELDS = ['title', 'xml'] as const

const route = getRouteApi(ROUTE_ID)

/** "Novo registro" and "Editar": title + the diagram in bpmn-js. */
export function ProcessForm(): React.JSX.Element {
  const search = readSearch(route.useSearch())
  if (search.process) return <ProcessFormLoaded id={search.process} />
  return <ProcessFormInner process={null} />
}

function ProcessFormLoaded({ id }: { id: string }): React.JSX.Element {
  const { data } = useSuspenseQuery(bpmProcessQueryOptions(id))
  // `key` remounts the form when the record changes: the editor reads the XML once.
  return (
    <ProcessFormInner
      key={data._id}
      process={data}
    />
  )
}

function ProcessFormInner({
  process,
}: {
  process: BpmProcess | null
}): React.JSX.Element {
  const navigate = route.useNavigate()
  const back = toView('list')
  const goBack = useFormShellBack(back)

  const form = useForm<FormType>({
    resolver: zodResolver(BpmProcessCreateValidator, { error: messages.error }),
    // A new process is already born with the initial diagram: saving without touching the
    // canvas is valid, and not an 'xml required'.
    defaultValues: {
      title: process?.title ?? '',
      xml: process?.xml ?? EMPTY_DIAGRAM,
    },
    mode: 'onTouched',
  })

  const create = useBpmProcessCreateMutation({
    async onSuccess(created, _variables, _result, { client }) {
      await invalidateResources(client, [['bpm']])
      toast.success(m.bpm_process_form_process_created(), {
        description: m.bpm_process_form_now_map_diagram_into_tables(),
      })
      form.reset()
      void navigate(toView('mapping', created._id))
    },
    onError(error, variables) {
      applyHTTPErrorToForm({
        form,
        error,
        fields: FORM_FIELDS,
        context: m.feedback_process_form_error_creating_process(),
        onRetry: () => create.mutate(variables),
      })
    },
  })

  const update = useBpmProcessUpdateMutation({
    async onSuccess(_data, _variables, _result, { client }) {
      await invalidateResources(client, [['bpm']])
      toast.success(m.bpm_process_form_process_saved())
      goBack()
    },
    onError(error, variables) {
      applyHTTPErrorToForm({
        form,
        error,
        fields: FORM_FIELDS,
        context: m.feedback_process_form_error_saving_process(),
        onRetry: () => update.mutate(variables),
      })
    },
  })

  const isPending = create.isPending || update.isPending

  async function onValid(values: FormType): Promise<void> {
    if (isPending) return
    if (process) {
      await update.mutateAsync({ _id: process._id, body: values })
      return
    }
    await create.mutateAsync(values)
  }

  let title: string = m.bpm_process_new_title()
  if (process) title = process.title

  return (
    <FormShell
      data-testid="bpm-form"
      formId={FORM_ID}
      back={back}
      isPending={isPending}
    >
      <FormShellHeader>
        <FormShellTitle>{title}</FormShellTitle>
        {process && (
          <Link
            {...toView('mapping', process._id)}
            className={buttonVariants({ variant: 'outline' })}
            data-slot="button"
            data-testid="bpm-go-mapping"
          >
            <FlowArrowIcon data-icon="inline-start" />
            {m.bpm_process_form_mapping()}
          </Link>
        )}
      </FormShellHeader>

      <FormShellContent onSubmit={detached(form.handleSubmit(onValid))}>
        <FieldGroup className="gap-4 p-3 sm:p-2">
          <AppField
            name="title"
            control={form.control}
          >
            <FieldText
              label={m.common_title()}
              placeholder={m.bpm_process_form_type_title()}
              disabled={isPending}
              icon={<TextTIcon />}
              required
            />
          </AppField>

          <AppField
            name="xml"
            control={form.control}
          >
            <BpmXmlInput />
          </AppField>
        </FieldGroup>
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard />
        <FormShellSubmit>{m.common_save()}</FormShellSubmit>
      </FormShellFooter>
    </FormShell>
  )
}

/** The BPM diagram, edited in the modeler and kept as XML. */
function BpmXmlInput(): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>('BpmXmlInput')
  return (
    <Field data-invalid={isInvalid}>
      <FieldTitle>{m.bpm_process_form_bpm_diagram()}</FieldTitle>
      <BpmnEditor
        value={field.value}
        onChange={field.onChange}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
