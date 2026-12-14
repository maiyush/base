import { useNavigate } from '@tanstack/react-router'

import {
  FormShell,
  FormShellContent,
  FormShellDiscard,
  FormShellFooter,
  FormShellHeader,
  FormShellLeaveGuard,
  FormShellSubmit,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { AccessDenied } from '#/components/common/route-status'
import {
  UploadingProvider,
  useIsUploading,
} from '#/components/common/uploading-context'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useResourceForm } from '#/hooks/use-resource-form'
import { usePermission } from '#/hooks/use-table-permission'
import { useTableCreateMutation } from '#/integrations/tanstack-query/mutations/table'
import { detached } from '#/lib/detached'
import { m } from '#/paraglide/messages.js'

import {
  TABLE_CREATE_FORM_FIELDS,
  TableCreateFormValidator,
  TableFieldsCreate,
  tableCreateFormDefaultValues,
} from './form-fields'

const BACK = { to: '/tables', search: { page: 1, perPage: 50 } } as const

export function TableFormCreate(): React.JSX.Element {
  return (
    <UploadingProvider>
      <TableFormCreateContent />
    </UploadingProvider>
  )
}

function TableFormCreateContent(): React.JSX.Element {
  const navigate = useNavigate()
  const permission = usePermission()
  const isUploading = useIsUploading()

  const { form, formId, isPending, onSubmit } = useResourceForm({
    formId: 'create-table-form',
    validator: TableCreateFormValidator,
    defaults: tableCreateFormDefaultValues,
    fields: TABLE_CREATE_FORM_FIELDS,
    mutation: useTableCreateMutation,
    invalidate: [queryKeys.tables.all],
    success: {
      title: m.tables_form_create_success_title(),
      description: m.tables_form_create_success_description(),
    },
    error: m.tables_form_create_error(),
    // Creating leads to the new table, not back to the listing: the destination
    // depends on the response, which is why it is not a fixed `backTo`.
    onSaved: (response) =>
      void navigate({ to: '/tables/$slug', params: { slug: response.slug } }),
    payload: (values) => ({
      name: values.name.trim(),
      slug: values.slug?.trim() || undefined,
      logo: values.logo,
      style: values.style,
    }),
  })

  // No skeleton: the private layout already waits for `/profile` in `beforeLoad`, so
  // the permission is never loading when this screen mounts (FE-168).
  const canCreate = permission.can('CREATE_TABLE')

  return (
    <FormShell
      data-testid="create-table-page"
      formId={formId}
      back={BACK}
      isPending={isPending}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.tables_form_create_new_table()}</FormShellTitle>
      </FormShellHeader>

      {!canCreate && (
        <PageShellContent>
          <AccessDenied />
        </PageShellContent>
      )}

      {canCreate && (
        <FormShellContent
          data-testid="create-table-form"
          onSubmit={detached(onSubmit)}
        >
          <TableFieldsCreate
            form={form}
            isPending={isPending}
          />
        </FormShellContent>
      )}

      {canCreate && (
        <FormShellFooter>
          <FormShellDiscard data-testid="create-table-cancel-btn" />
          <FormShellSubmit
            data-testid="create-table-submit-btn"
            disabled={isUploading}
          >
            {m.common_create()}
          </FormShellSubmit>
        </FormShellFooter>
      )}
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
