import { zodResolver } from '@hookform/resolvers/zod'
import type { QueryClient } from '@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, useNavigate } from '@tanstack/react-router'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  FormShell,
  FormShellDiscard,
  FormShellFooter,
  FormShellForm,
  FormShellHeader,
  FormShellSubmit,
  FormShellTitle,
} from '#/components/common/form-shell'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { useSingleFlightSubmit } from '#/hooks/use-single-flight-submit'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldCreateMutation,
  useGroupFieldCreateMutation,
} from '#/integrations/tanstack-query/mutations/field'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { detached } from '#/lib/detached'
import { toCategoryTree } from '#/lib/document-helpers'
import { FIELD_TYPE, TABLE_TYPE } from '#/lib/entity'
import type { FieldType } from '#/lib/entity'
import {
  FieldFormValidator,
  defaultFormatForFieldType,
} from '#/lib/field-form-defaults'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { fieldFormMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Category, WorkspaceFieldShowResponse } from '@lowcodejs/shared'

import { CreateFieldSkeleton } from './field-create-skeleton'
import {
  FIELD_CREATE_FORM_FIELDS,
  FieldFieldsCreate,
  fieldCreateFormDefaultValues,
} from './field-fields-create'
import type { FieldCreateFormValues } from './field-fields-create'
import { buildFieldPayloadBase } from './field-payload'
import { tableGateFallback, useBackToTable } from './table-gate'

const route = getRouteApi('/_private/tables/$slug/field/new')

const FORM_ID = 'field-create-form'
const BACK = { to: '/tables' } as const

export function FieldFormCreate(): React.JSX.Element {
  const navigate = useNavigate()

  const { slug } = route.useParams()
  const goBack = useBackToTable(slug)

  const { 'field-type': defaultFieldType, group: groupSlug } = route.useSearch()

  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)

  const form = useForm<FieldCreateFormValues>({
    resolver: zodResolver(FieldFormValidator, {
      error: fieldFormMessages.error,
    }),
    defaultValues: {
      ...fieldCreateFormDefaultValues,
      type: defaultFieldType ?? '',
      format: defaultFormatForFieldType(defaultFieldType ?? ''),
    },
    mode: 'onTouched',
  })

  /**
   * The same outcome serves both mutations (table field and group field),
   * which is why it gets the `client` — which comes from the callback `context`, the last
   * argument. A new field changes the table shape and what each row returns:
   * the tables detail goes stale (the relationship creates the mirror on the other one) and
   * everything living under this one (`fields`, `rows`, `groups`). It used to be
   * `tables.all`, which refetched every list and every record of every table.
   */
  const onCreateSuccess = async (client: QueryClient): Promise<void> => {
    await invalidateResources(client, [['tableFields', slug]])

    toast.success(m.fields_field_form_create_field_created(), {
      description: m.fields_field_form_create_field_created_successfully(),
    })
    form.reset()
    void navigate({
      to: '/tables/$slug',
      replace: true,
      params: { slug },
    })
  }

  /**
   * `retry` comes from outside because the same handler serves two mutations: the table
   * field and the group field. Without it the server error toast goes away in
   * four seconds and the user is left with nothing to do.
   */
  const onCreateError = (error: Error, retry: () => void): void => {
    applyHTTPErrorToForm({
      form,
      error,
      fields: FIELD_CREATE_FORM_FIELDS,
      context: m.feedback_field_form_create_error_creating_field(),
      onRetry: retry,
    })
  }

  const create = useFieldCreateMutation({
    slug,
    onSuccess: (_data, _variables, _onMutateResult, { client }) =>
      onCreateSuccess(client),
    onError: (error, variables) =>
      onCreateError(error, () => create.mutate(variables)),
  })

  const createGroupField = useGroupFieldCreateMutation({
    onSuccess: (_data, _variables, _onMutateResult, { client }) =>
      onCreateSuccess(client),
    onError: (error, variables) =>
      onCreateError(error, () => createGroupField.mutate(variables)),
  })

  async function onValid(value: FieldCreateFormValues): Promise<void> {
    if (create.status === 'pending' || createGroupField.status === 'pending')
      return

    // The validator already rejects an empty type; the guard exists so the payload
    // gets the enum without a cast.
    const type = value.type
    if (!type) return

    let category: Array<Category> = []
    if ((value.category?.length ?? 0) > 0) {
      category = toCategoryTree(value.category ?? [])
    }

    const payload: Partial<WorkspaceFieldShowResponse> = {
      ...buildFieldPayloadBase(value),
      slug: value.slug,
      type,
      required: value.required,
      category,
    }

    if (groupSlug) {
      await createGroupField.mutateAsync({
        tableSlug: slug,
        groupSlug,
        data: payload,
      })
    } else {
      await create.mutateAsync({
        ...payload,
        group: null,
      })
    }
  }

  const isPending =
    create.status === 'pending' || createGroupField.status === 'pending'

  // One create per click series: double click created two fields (FLD-01e).
  // Before the gate below: a hook does not follow an early return.
  const submit = useSingleFlightSubmit(form.handleSubmit(onValid), isPending)

  const fallback = tableGateFallback({
    table,
    permission,
    action: 'CREATE_FIELD',
    skeleton: <CreateFieldSkeleton />,
  })
  if (fallback) return fallback

  // A field group does not nest a group, reaction, evaluation nor relationship.
  let blockedTypes: Array<FieldType> = []
  if (
    !!groupSlug ||
    (table.status === 'success' && table.data.type === TABLE_TYPE.FIELD_GROUP)
  ) {
    blockedTypes = [
      FIELD_TYPE.FIELD_GROUP,
      FIELD_TYPE.REACTION,
      FIELD_TYPE.EVALUATION,
      FIELD_TYPE.RELATIONSHIP,
    ]
  }

  let headerTitle: string = m.fields_new_title()
  if (defaultFieldType === FIELD_TYPE.FIELD_GROUP) {
    headerTitle = m.fields_new_group_title()
  }

  return (
    <FormShell
      data-testid="create-field-page"
      formId={FORM_ID}
      back={BACK}
      onBack={goBack}
      isPending={isPending}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{headerTitle}</FormShellTitle>
      </FormShellHeader>

      {defaultFieldType === FIELD_TYPE.FIELD_GROUP && (
        <Alert
          variant="info"
          className="mx-2 mb-2 w-auto"
        >
          <AlertDescription>
            {m.fields_field_form_create_group_gathers_several_fields_repeat()}
          </AlertDescription>
        </Alert>
      )}

      <FormShellForm
        data-testid="create-field-form"
        className="min-h-0 overflow-auto"
        onSubmit={detached(submit)}
      >
        <FieldFieldsCreate
          form={form}
          isPending={isPending}
          tableSlug={slug}
          blockedTypes={blockedTypes}
          isGroupField={!!groupSlug}
          defaultFieldType={defaultFieldType}
        />
      </FormShellForm>

      <FormShellFooter>
        <FormShellDiscard />
        <FormShellSubmit data-testid="create-field-submit-btn">
          {m.common_create()}
        </FormShellSubmit>
      </FormShellFooter>
    </FormShell>
  )
}
