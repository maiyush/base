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
import { TableFormSkeleton } from '#/components/common/table-form-skeleton'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { useResourceForm } from '#/hooks/use-resource-form'
import { usePermission } from '#/hooks/use-table-permission'
import { HTTPErrorCode } from '#/integrations/tanstack-query/http'
import { useTableCloneMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { detached } from '#/lib/detached'
import { AREA_CAPABILITY } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'

import {
  CLONE_TABLE_FORM_FIELDS,
  CloneTableFormValidator,
  TableFieldsClone,
  cloneTableFormDefaultValues,
} from './form-fields'

const BACK = { to: '/tables/new', search: { page: 1, perPage: 50 } } as const

export function TableFormClone(): React.JSX.Element {
  const navigate = useNavigate()
  const permission = usePermission()
  const planeAccess = usePlaneAccess()

  const { form, formId, isPending, onSubmit } = useResourceForm({
    formId: 'clone-table-form',
    validator: CloneTableFormValidator,
    defaults: cloneTableFormDefaultValues,
    fields: CLONE_TABLE_FORM_FIELDS,
    mutation: useTableCloneMutation,
    invalidate: [queryKeys.tables.all],
    success: {
      title: m.tables_form_clone_success_title(),
      description: m.tables_form_clone_success_description(),
    },
    error: m.tables_form_clone_error(),
    // Cloning leads to the new table, not back to the choice.
    onSaved: (data) =>
      void navigate({ to: '/tables/$slug', params: { slug: data.slug } }),
    // A disabled extension is not a network failure: says so on the template field (#40).
    handleError: (error, cloneForm) => {
      if (error.code !== HTTPErrorCode.EXTENSION_NOT_ACTIVE) return false
      cloneForm.setError('MODEL_CLONE_TABLES', {
        type: 'server',
        message: error.message,
      })
      return true
    },
    payload: (values) => ({
      baseTableId: values.MODEL_CLONE_TABLES,
      name: values.name.trim(),
    }),
  })

  // The clone route requires USE_CLONE_TABLE besides creating a table: with only
  // CREATE_TABLE the screen opened the form and the API rejected with 403.
  const canCreate =
    !permission.isLoading &&
    permission.can('CREATE_TABLE') &&
    planeAccess.can(AREA_CAPABILITY.USE_CLONE_TABLE)

  return (
    <FormShell
      formId={formId}
      back={BACK}
      isPending={isPending}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>
          {m.tables_form_clone_create_new_table_using_template()}
        </FormShellTitle>
      </FormShellHeader>

      {permission.isLoading && (
        <PageShellContent>
          <TableFormSkeleton />
        </PageShellContent>
      )}

      {!permission.isLoading && !canCreate && (
        <PageShellContent>
          <AccessDenied />
        </PageShellContent>
      )}

      {canCreate && (
        <FormShellContent
          data-testid="clone-table-form"
          onSubmit={detached(onSubmit)}
        >
          <TableFieldsClone
            form={form}
            isPending={isPending}
          />
        </FormShellContent>
      )}

      {canCreate && (
        <FormShellFooter>
          <FormShellDiscard data-testid="clone-table-cancel-btn" />
          <FormShellSubmit data-testid="clone-table-submit-btn">
            {m.common_create()}
          </FormShellSubmit>
        </FormShellFooter>
      )}
      <FormShellLeaveGuard form={form} />
    </FormShell>
  )
}
