import { PencilIcon, TrashIcon } from '@phosphor-icons/react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import type React from 'react'
import { toast } from 'sonner'

import {
  FormShell,
  FormShellFooter,
  FormShellHeader,
  FormShellTitle,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { LoadError } from '#/components/common/route-status'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { useTablePermission } from '#/hooks/use-table-permission'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useFieldTrashMutation } from '#/integrations/tanstack-query/mutations/field'
import {
  fieldQueryOptions,
  groupFieldQueryOptions,
} from '#/integrations/tanstack-query/queries/field'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { FieldDetailSkeleton } from './field-detail-skeleton'
import { FieldView } from './field-view'
import { tableGateFallback, useBackToTable } from './table-gate'
import { isFieldEditable } from '../field/$fieldId/-field'

const route = getRouteApi('/_private/tables/$slug/field/$fieldId/')

export const FIELD_FORM_ID = 'field-update-form'

export const FIELD_BACK = { to: '/tables' } as const

export type FieldRead = {
  readonly table: UseQueryResult<WorkspaceTableShowResponse>
  readonly read: UseQueryResult<WorkspaceFieldShowResponse>
  readonly permission: ReturnType<typeof useTablePermission>
}

/**
 * The table, the field (of the table or of a field group) and the permission,
 * as the detail and the edit of a field read them.
 */
export function useFieldRead(
  slug: string,
  fieldId: string,
  groupSlug: string | undefined,
): FieldRead {
  const table = useQuery(tableQueryOptions(slug))
  // The two factories have a different literal `queryKey`, so a single `let`
  // cannot hold them without widening the type. One `useQuery` per branch with `enabled`
  // keeps the hooks order stable and each key narrow, like the loader one.
  const readField = useQuery({
    ...fieldQueryOptions(slug, fieldId),
    enabled: !groupSlug && Boolean(slug) && Boolean(fieldId),
  })

  const readGroupField = useQuery({
    ...groupFieldQueryOptions(slug, groupSlug ?? '', fieldId),
    enabled: Boolean(groupSlug) && Boolean(slug) && Boolean(fieldId),
  })

  let read = readField
  if (groupSlug) read = readGroupField
  const permission = useTablePermission(table.data)

  return { table, read, permission }
}

/** What the field carries that the person must know before reading or editing it. */
export function FieldAlerts({
  read,
}: {
  readonly read: UseQueryResult<WorkspaceFieldShowResponse>
}): React.JSX.Element | null {
  if (read.status !== 'success') return null
  const field = read.data

  return (
    <>
      {field.type === FIELD_TYPE.FIELD_GROUP && (
        <Alert
          variant="info"
          className="mx-2 mb-2 w-auto"
        >
          <AlertDescription>
            {m.fields_field_detail_field_group_made_other_fields()}
          </AlertDescription>
        </Alert>
      )}
      {field.locked && !field.native && (
        <Alert
          variant="warning"
          className="mx-2 mb-2 w-auto"
        >
          <AlertDescription>
            {m.fields_field_detail_field_part_preset_cannot_changed()}
          </AlertDescription>
        </Alert>
      )}
      {field.native && (
        <Alert
          variant="info"
          className="mx-2 mb-2 w-auto"
        >
          <AlertDescription>
            {m.fields_field_detail_native_field_only_customize_display()}
          </AlertDescription>
        </Alert>
      )}
      {field.type === FIELD_TYPE.RELATIONSHIP &&
        !field.relationship?.table?._id && (
          <Alert
            variant="destructive"
            className="mx-2 mb-2 w-auto"
          >
            <AlertDescription>
              {m.fields_field_detail_relationship_not_configured_linked_table()}
            </AlertDescription>
          </Alert>
        )}
    </>
  )
}

/** The field still loading or failed to load; nothing once it is there. */
export function FieldReadStatus({
  read,
}: {
  readonly read: UseQueryResult<WorkspaceFieldShowResponse>
}): React.JSX.Element | null {
  if (read.status === 'error') {
    return (
      <LoadError
        message={m.fields_field_detail_there_error_fetching_field_data()}
        refetch={detached(read.refetch)}
      />
    )
  }
  if (read.status === 'pending') {
    return (
      <div className="p-4">
        <FieldDetailSkeleton />
      </div>
    )
  }
  return null
}

export function FieldDetail(): React.JSX.Element {
  const { slug, fieldId } = route.useParams()
  const { group: groupSlug } = route.useSearch()
  const goBack = useBackToTable(slug)
  const { table, read, permission } = useFieldRead(slug, fieldId, groupSlug)

  const fallback = tableGateFallback({
    table,
    permission,
    action: 'UPDATE_FIELD',
    skeleton: <FieldDetailSkeleton />,
  })
  if (fallback) return fallback

  let headerTitle: string = m.fields_detail_title()
  if (read.status === 'success' && read.data.type === FIELD_TYPE.FIELD_GROUP) {
    headerTitle = m.fields_detail_group_title()
  }

  // In read mode, discarding is leaving the screen -- the FormShell default.
  return (
    <FormShell
      data-testid="field-detail-page"
      formId={FIELD_FORM_ID}
      back={FIELD_BACK}
      onBack={goBack}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{headerTitle}</FormShellTitle>

        {read.status === 'success' &&
          permission.can('UPDATE_FIELD') &&
          isFieldEditable(read.data) && (
            <Button
              className="cursor-pointer"
              size="sm"
              data-testid="field-edit-btn"
              nativeButton={false}
              render={
                <Link
                  role={undefined}
                  to="/tables/$slug/field/$fieldId/edit"
                  params={{ slug, fieldId }}
                  search={{ group: groupSlug }}
                />
              }
            >
              <PencilIcon data-icon="inline-start" />
              <span>{m.common_edit()}</span>
            </Button>
          )}
      </FormShellHeader>

      <FieldAlerts read={read} />

      <PageShellContent className="overflow-hidden">
        <FieldReadStatus read={read} />
        {read.status === 'success' && (
          <FieldDetailContent
            data={read.data}
            slug={slug}
          />
        )}
      </PageShellContent>
    </FormShell>
  )
}

type FieldDetailContentProps = {
  readonly data: WorkspaceFieldShowResponse
  readonly slug: string
}

function FieldDetailContent({
  data,
  slug,
}: FieldDetailContentProps): React.JSX.Element {
  const goBack = useBackToTable(slug)

  const isBrokenRelationship =
    data.type === FIELD_TYPE.RELATIONSHIP &&
    !data.relationship?.table?._id &&
    !data.trashed

  const trash = useFieldTrashMutation({
    async onSuccess(_data, _variables, _onMutateResult, { client }) {
      // Through `.all`, not `detail`: `rows` and `fields` live under the
      // `tables` prefix, but **not** under `tables.detail` — touching
      // a field changes the column the already loaded rows draw.
      await invalidateResources(client, [['tables']])
      toast.warning(m.fields_field_detail_field_moved_trash_2(), {
        description: m.fields_field_detail_field_moved_trash(),
      })
      goBack()
    },
    onError(error: Error) {
      handleApiError(error, {
        context: m.feedback_field_detail_error_moving_field_trash(),
      })
    },
  })

  return (
    <>
      <div className="flex-1 flex flex-col min-h-0 overflow-auto">
        <FieldView data={data} />
      </div>

      {/* In read mode the footer only exists for the broken relationship action;
          the 'Voltar' repeated the header arrow. */}
      {isBrokenRelationship && (
        <FormShellFooter>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="cursor-pointer max-w-40 w-full"
            disabled={trash.status === 'pending'}
            onClick={() => trash.mutate({ slug, fieldId: data._id })}
          >
            {trash.status === 'pending' && <Spinner data-icon="inline-start" />}
            {trash.status !== 'pending' && (
              <TrashIcon data-icon="inline-start" />
            )}
            <span>{m.common_move_to_trash()}</span>
          </Button>
        </FormShellFooter>
      )}
    </>
  )
}
