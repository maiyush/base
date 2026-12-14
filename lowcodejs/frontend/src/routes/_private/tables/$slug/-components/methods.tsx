import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { toast } from 'sonner'

import {
  FormShell,
  FormShellFooter,
  FormShellForm,
  FormShellHeader,
  FormShellSubmit,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { Skeleton } from '#/components/ui/skeleton'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableUpdateMutation } from '#/integrations/tanstack-query/mutations/table'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import {
  MethodsFormFields,
  TABLE_METHODS_FORM_FIELDS,
  TableMethodsFormValidator,
  tableMethodsFormDefaultValues,
} from './methods-form'
import type { TableMethodsFormValues } from './methods-form'
import { tableGateFallback, useBackToTable } from './table-gate'

const route = getRouteApi('/_private/tables/$slug/methods/')

const FORM_ID = 'methods-form'
const BACK = { to: '/tables' } as const

export function TableMethods(): React.JSX.Element {
  const { slug } = route.useParams()
  const goBack = useBackToTable(slug)
  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)

  const fallback = tableGateFallback({
    table,
    permission,
    action: 'UPDATE_TABLE',
    skeleton: (
      <div className="p-4 flex flex-col gap-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-75 w-full" />
        <Skeleton className="h-10 w-32 ml-auto" />
      </div>
    ),
  })
  if (fallback) return fallback

  return (
    <FormShell
      data-testid="methods-page"
      formId={FORM_ID}
      back={BACK}
      onBack={goBack}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.tables_methods_table_methods()}</FormShellTitle>
      </FormShellHeader>

      <PageShellContent className="overflow-hidden">
        {table.status === 'success' && (
          <MethodsFormContent
            data={table.data}
            tableSlug={slug}
          />
        )}
      </PageShellContent>
    </FormShell>
  )
}

type MethodsFormContentProps = {
  readonly data: WorkspaceTableShowResponse
  readonly tableSlug: string
}

function MethodsFormContent({
  data,
  tableSlug,
}: MethodsFormContentProps): React.JSX.Element {
  // The schema already existed but was not bound to the form: only now does the IIFE
  // rule fail the submit instead of letting code outside the format through.
  const { form, onSubmit } = useMutationForm({
    validator: TableMethodsFormValidator,
    defaults: {
      ...tableMethodsFormDefaultValues,
      onLoad: data.methods.onLoad.code ?? '',
      beforeSave: data.methods.beforeSave.code ?? '',
      afterSave: data.methods.afterSave.code ?? '',
    },
    fields: TABLE_METHODS_FORM_FIELDS,
    mutation: useTableUpdateMutation,
    error: m.tables_methods_update_error(),
    payload: (values: TableMethodsFormValues) => ({
      routeSlug: tableSlug,
      name: data.name,
      description: data.description,
      logo: data.logo?._id ?? null,
      style: data.style,
      fieldOrderList: data.fieldOrderList,
      fieldOrderForm: data.fieldOrderForm,
      fieldOrderFilter: data.fieldOrderFilter,
      fieldOrderDetail: data.fieldOrderDetail,
      methods: {
        onLoad: {
          code: values.onLoad || null,
        },
        beforeSave: {
          code: values.beforeSave || null,
        },
        afterSave: {
          code: values.afterSave || null,
        },
      },
    }),
    async onSuccess(_data, _values, { client }) {
      await invalidateResources(client, [['tables']])

      toast.info(m.tables_methods_methods_updated(), {
        description: m.tables_methods_table_methods_were_updated_successfully(),
      })
    },
  })

  return (
    <>
      <FormShellForm
        className="min-h-0 overflow-auto"
        onSubmit={detached(onSubmit)}
      >
        <MethodsFormFields
          form={form}
          table={data}
        />
      </FormShellForm>

      {/* Without `UPDATE_TABLE` the whole screen is already "Acesso negado" (TableMethods). */}
      <FormShellFooter>
        <FormShellSubmit
          className="w-full max-w-3xs"
          data-testid="methods-submit-btn"
          pending={form.formState.isSubmitting}
        >
          {m.tables_methods_save_methods()}
        </FormShellSubmit>
      </FormShellFooter>
    </>
  )
}
