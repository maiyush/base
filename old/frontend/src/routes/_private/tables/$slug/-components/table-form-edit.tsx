import { useQuery } from '@tanstack/react-query'
import { getRouteApi, useNavigate } from '@tanstack/react-router'
import type React from 'react'
import { toast } from 'sonner'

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
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useMutationForm } from '#/hooks/use-mutation-form'
import { useTablePermission } from '#/hooks/use-table-permission'
import { useTableUpdateMutation } from '#/integrations/tanstack-query/mutations/table'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { detached } from '#/lib/detached'
import { TABLE_PROFILE } from '#/lib/entity'
import { choice } from '#/lib/list-search'
import {
  COLLABORATION_PRESET,
  applyCollaborationPreset,
} from '#/lib/table-permission-presets'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { TABLES_BACK, tableDetailGate } from './detail'
import {
  TABLE_UPDATE_FORM_FIELDS,
  TableDetailFormValidator,
  TableFieldsDetail,
} from './detail-fields'
import type { TableUpdateFormValues } from './detail-fields'
import { useBackToTable } from './table-gate'

const route = getRouteApi('/_private/tables/$slug/edit')

const FORM_ID = 'table-update-form'

/** The saved sorting in the select option format (`field:asc|desc`). */
function orderValue(order: WorkspaceTableShowResponse['order']): string {
  if (!order?.field || !order.direction) return 'none'
  return `${order.field}:${order.direction}`
}

export function TableFormEdit(): React.JSX.Element {
  const { slug } = route.useParams()
  const read = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(read.data)

  const gate = tableDetailGate(read, permission)
  if (gate.kind === 'fallback') return gate.fallback

  return <TableFormEditContent data={gate.table} />
}

type TableFormEditContentProps = {
  readonly data: WorkspaceTableShowResponse
}

function TableFormEditContent({
  data,
}: TableFormEditContentProps): React.JSX.Element {
  const navigate = useNavigate()
  const goBack = useBackToTable(data.slug)
  // Discarding goes back to the detail, without stacking the edit.
  const goToDetail = useFormShellBack({
    to: '/tables/$slug/detail',
    params: { slug: data.slug },
  })

  const { form, isPending, onSubmit } = useMutationForm({
    validator: TableDetailFormValidator,
    fields: TABLE_UPDATE_FORM_FIELDS,
    mutation: useTableUpdateMutation,
    error: m.tables_form_edit_error(),
    defaults: {
      name: data.name,
      slug: data.slug,
      description: data.description ?? '',
      style: data.style,
      logo: data.logo?._id ?? null,
      logoFile: new Array<File>(),
      // Ensures the 10 keys (the Privado preset: all Ninguém) and overlays them with
      // what the table has.
      permissions: {
        ...applyCollaborationPreset(COLLABORATION_PRESET.PRIVATE, null),
        ...(data.permissions ?? {}),
      },
      // The owner lives in the "Dono" field: listed among the guests it became a
      // removable chip, with a role the Select does not offer.
      members: (data.members ?? []).filter(
        (member) => member.profile !== TABLE_PROFILE.OWNER,
      ),
      owner: data.owner?._id ?? '',
      order: orderValue(data.order),
      layoutFields: {
        title: data.layoutFields?.title ?? '',
        description: data.layoutFields?.description ?? '',
        cover: data.layoutFields?.cover ?? '',
        category: data.layoutFields?.category ?? '',
        startDate: data.layoutFields?.startDate ?? '',
        endDate: data.layoutFields?.endDate ?? '',
        color: data.layoutFields?.color ?? '',
        participants: data.layoutFields?.participants ?? '',
        reminder: data.layoutFields?.reminder ?? '',
      },
      rowSlugFieldId: data.rowSlugFieldId ?? null,
    },
    payload: (values: TableUpdateFormValues) => {
      let orderPayload: { field: string; direction: 'asc' | 'desc' } | null =
        null
      if (values.order && values.order !== 'none') {
        const [field, rawDirection] = values.order.split(':')
        // The option is built by `orderOptions`, always `slug:asc|desc`.
        const direction = choice(rawDirection, ['asc', 'desc'] as const)
        if (field === undefined || direction === undefined) return null
        orderPayload = { field, direction }
      }

      return {
        routeSlug: data.slug,
        slug: values.slug.trim() || undefined,
        name: values.name || data.name,
        description: values.description || null,
        // `logo` is born with the saved one; `null` here is the user removing the logo.
        logo: values.logo || null,
        style: values.style,
        fieldOrderList: data.fieldOrderList,
        fieldOrderForm: data.fieldOrderForm,
        fieldOrderFilter: data.fieldOrderFilter,
        fieldOrderDetail: data.fieldOrderDetail,
        permissions: values.permissions,
        // The OWNER membership goes back to the payload: the API saves `members` as it arrives,
        // and without it the owner would leave the members list.
        members: [
          ...(data.members ?? []).filter(
            (member) => member.profile === TABLE_PROFILE.OWNER,
          ),
          ...values.members,
        ],
        owner: values.owner || undefined,
        methods: {
          ...data.methods,
        },
        order: orderPayload,
        layoutFields: {
          title: values.layoutFields.title || null,
          description: values.layoutFields.description || null,
          cover: values.layoutFields.cover || null,
          category: values.layoutFields.category || null,
          startDate: values.layoutFields.startDate || null,
          endDate: values.layoutFields.endDate || null,
          color: values.layoutFields.color || null,
          participants: values.layoutFields.participants || null,
          reminder: values.layoutFields.reminder || null,
        },
        rowSlugFieldId: values.rowSlugFieldId || null,
      }
    },
    async onSuccess(responseData, _values, { client }) {
      // With the URL changed, the old slug queries (the table, still
      // mounted on this screen) must not be refetched: the API answers 404.
      const oldSlug = data.slug
      const renamed = responseData.slug !== oldSlug
      const isOld = (query: { queryKey: ReadonlyArray<unknown> }): boolean =>
        renamed && query.queryKey.includes(oldSlug)

      // Without this the next screen read the previous cache: the slug may have
      // changed, and the listing and the detail kept the old name.
      await client.invalidateQueries({
        queryKey: queryKeys.tables.all,
        predicate: (query) => !isOld(query),
      })

      toast.success(m.tables_table_form_edit_table_updated(), {
        description: m.tables_table_form_edit_table_data_updated_successfully(),
      })

      await navigate({
        to: '/tables/$slug',
        params: { slug: responseData.slug },
      })
      client.removeQueries({
        queryKey: queryKeys.tables.all,
        predicate: isOld,
      })
    },
  })

  // Discarding clears the form and goes back to read mode, as the mode switch
  // on the same screen did.
  function discard(): void {
    form.reset()
    goToDetail()
  }

  return (
    <FormShell
      data-testid="table-detail-view-page"
      formId={FORM_ID}
      back={TABLES_BACK}
      onBack={goBack}
      isPending={isPending}
      onDiscard={discard}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.tables_table_form_edit_edit_table()}</FormShellTitle>
      </FormShellHeader>

      <FormShellContent
        data-testid="table-update-form"
        // Full width, like the table detail: the `max-w-3xl` cap of the
        // FormShellContent squeezed the edit form to the left.
        className="min-h-0 max-w-none overflow-auto"
        onSubmit={detached(onSubmit)}
      >
        <TableFieldsDetail
          form={form}
          isPending={isPending}
          mode="edit"
          tableData={data}
        />
      </FormShellContent>

      <FormShellFooter>
        <FormShellDiscard data-testid="table-update-cancel-btn" />
        <FormShellSubmit data-testid="table-update-submit-btn" />
      </FormShellFooter>
    </FormShell>
  )
}
