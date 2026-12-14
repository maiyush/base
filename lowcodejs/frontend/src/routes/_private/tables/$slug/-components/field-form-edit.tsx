import { zodResolver } from '@hookform/resolvers/zod'
import type { QueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import type React from 'react'
import type { Resolver } from 'react-hook-form'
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
  useFormShellBack,
} from '#/components/common/form-shell'
import { PageShellContent } from '#/components/common/page-shell'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useFieldUpdateMutation,
  useGroupFieldUpdateMutation,
} from '#/integrations/tanstack-query/mutations/field'
import { detached } from '#/lib/detached'
import { FIELD_TYPE } from '#/lib/entity'
import {
  FieldNativeFormValidator,
  FieldUpdateFormValidator,
} from '#/lib/field-form-defaults'
import { applyHTTPErrorToForm } from '#/lib/form-errors'
import { buildFieldPermissions, isFieldShownInContext } from '#/lib/permission'
import { defaultIds } from '#/lib/row-form-value'
import { fieldFormMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type {
  Merge,
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  FIELD_BACK,
  FIELD_FORM_ID,
  FieldAlerts,
  FieldReadStatus,
  useFieldRead,
} from './field-detail'
import { FieldDetailSkeleton } from './field-detail-skeleton'
import {
  FIELD_UPDATE_FORM_FIELDS,
  FieldFieldsUpdate,
} from './field-fields-update'
import type { FieldUpdateFormValues } from './field-fields-update'
import { buildFieldPayloadBase } from './field-payload'
import { tableGateFallback, useBackToTable } from './table-gate'

const route = getRouteApi('/_private/tables/$slug/field/$fieldId/edit')

/**
 * A multiple USER_GROUP field keeps several ids, and its default value selector
 * is multi. Collapsing to the first element made the edit open with a
 * single group, and saving discarded the rest. The other types keep a
 * scalar value in the form.
 */
function defaultValueToForm(
  data: WorkspaceFieldShowResponse,
): string | Array<string> {
  const keepsList =
    data.type === FIELD_TYPE.USER_GROUP && Boolean(data.multiple)
  if (keepsList) return defaultIds(data)
  return defaultIds(data)[0] ?? ''
}

/**
 * The form values from the field. It is the same for opening the edit and
 * for the `reset` after saving: with no argument `reset` went back to the
 * first render `defaultValues` (doc: react-hook-form.com/docs/useform/reset).
 */
function fieldToFormValues(
  data: WorkspaceFieldShowResponse,
): FieldUpdateFormValues {
  return {
    name: data.name,
    slug: data.slug,
    tip: data.tip ?? '',
    label: {
      list: data.label?.list ?? '',
      filter: data.label?.filter ?? '',
      form: data.label?.form ?? '',
      detail: data.label?.detail ?? '',
    },
    type: data.type,
    format: data.format ?? '',
    validations: data.validations ?? [],
    defaultValue: defaultValueToForm(data),
    dropdown: (data.dropdown ?? []).map((d) => ({
      id: d.id,
      label: d.label,
      color: d.color,
    })),
    allowCustomDropdownOptions: data.allowCustomDropdownOptions ?? false,
    allowCreateRelationshipRecords:
      data.allowCreateRelationshipRecords ?? false,
    fillWithCurrentUserWhenEmpty: data.fillWithCurrentUserWhenEmpty ?? false,
    fillWithCurrentUserGroupsWhenEmpty:
      data.fillWithCurrentUserGroupsWhenEmpty ?? false,
    relationship: {
      tableId: data.relationship?.table?._id ?? '',
      tableSlug: data.relationship?.table?.slug ?? '',
      fieldId: data.relationship?.field?._id ?? '',
      fieldSlug: data.relationship?.field?.slug ?? '',
      order: data.relationship?.order ?? '',
      customLabel: data.relationship?.customLabel ?? false,
      labelParts: data.relationship?.labelParts ?? [],
      labelSeparator: data.relationship?.labelSeparator ?? ' - ',
      sourceVisible: data.relationship?.visible ?? true,
      mirrorMultiple: data.relationship?.mirror?.multiple ?? false,
      mirrorVisible: data.relationship?.mirror?.visible ?? false,
      mirrorLabel: data.relationship?.mirror?.label ?? '',
      onDelete: data.relationship?.onDelete ?? 'SET_NULL',
      formMode: data.relationship?.formMode ?? 'select',
      max: data.relationship?.max ?? null,
    },
    category: data.category ?? [],
    multiple: data.multiple,
    showInFilter: data.showInFilter,
    showInParentList: data.showInParentList ?? false,
    // Without the `permissions` map, the binding comes from the legacy showIn*.
    permissions:
      data.permissions ??
      buildFieldPermissions(
        isFieldShownInContext(data, 'list'),
        isFieldShownInContext(data, 'form'),
        isFieldShownInContext(data, 'detail'),
      ),
    required: data.required,
    trashed: Boolean(data.trashed),
    widthInForm: data.widthInForm ?? 50,
    widthInList: data.widthInList ?? 10,
    visibleChipsLimit: data.visibleChipsLimit ?? null,
    htmlContent: data.htmlContent ?? '',
  }
}

export function FieldFormEdit(): React.JSX.Element {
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

  return (
    <FormShell
      data-testid="field-detail-page"
      formId={FIELD_FORM_ID}
      back={FIELD_BACK}
      onBack={goBack}
    >
      <FormShellHeader borderBottom={false}>
        <FormShellTitle>{m.fields_field_form_edit_edit_field()}</FormShellTitle>
      </FormShellHeader>

      <FieldAlerts read={read} />

      <PageShellContent className="overflow-hidden">
        <FieldReadStatus read={read} />
        {read.status === 'success' && (
          <FieldEditContent
            data={read.data}
            table={table.data}
            slug={slug}
            groupSlug={groupSlug}
          />
        )}
      </PageShellContent>
    </FormShell>
  )
}

type FieldEditContentProps = {
  readonly data: WorkspaceFieldShowResponse
  readonly table?: WorkspaceTableShowResponse
  readonly slug: string
  /** Group slug (when in a group context) */
  readonly groupSlug?: string
}

function FieldEditContent({
  data,
  table,
  slug,
  groupSlug,
}: FieldEditContentProps): React.JSX.Element {
  // Saving or discarding goes back to the detail, without stacking the edit.
  const goToDetail = useFormShellBack({
    to: '/tables/$slug/field/$fieldId',
    params: { slug, fieldId: data._id },
    search: { group: groupSlug },
  })

  // A native field validates only the label; name/slug/type are fixed and must not
  // fail the form (native slugs do not pass the user slug rule).
  // The annotation holds both branches in the same type: both validators produce
  // the same shape, and without it the `let` widens to `Resolver<FieldValues>`.
  let resolver: Resolver<FieldUpdateFormValues> = zodResolver(
    FieldUpdateFormValidator,
    { error: fieldFormMessages.error },
  )
  if (data.native) {
    resolver = zodResolver(FieldNativeFormValidator, {
      error: fieldFormMessages.error,
    })
  }

  const form = useForm<FieldUpdateFormValues>({
    resolver,
    defaultValues: fieldToFormValues(data),
    mode: 'onTouched',
  })

  const handleUpdateSuccess = (response: WorkspaceFieldShowResponse): void => {
    const wasTrashed = Boolean(data.trashed)
    const isTrashed = Boolean(response.trashed)

    if (!wasTrashed && isTrashed) {
      toast.warning(m.fields_field_form_edit_field_moved_trash(), {
        description: m.fields_field_form_edit_field_moved_trash_restore_go(),
      })
    } else if (wasTrashed && !isTrashed) {
      toast.success(m.fields_field_form_edit_field_restored(), {
        description: m.fields_field_form_edit_field_restored_move_trash_go(),
      })
    } else {
      toast.success(m.fields_field_form_edit_field_updated(), {
        description: m.fields_field_form_edit_field_data_updated_successfully(),
      })
    }

    form.reset(fieldToFormValues(response))
    goToDetail()
  }

  /**
   * `retry` comes from outside because the same handler serves two mutations: the table
   * field and the group field. Without it the server error toast goes away in
   * four seconds and the user is left with nothing to do.
   */
  const handleUpdateError = (error: Error, retry: () => void): void => {
    applyHTTPErrorToForm({
      form,
      error,
      fields: FIELD_UPDATE_FORM_FIELDS,
      context: m.feedback_field_form_edit_error_updating_field(),
      onRetry: retry,
    })
  }

  // Invalidate the table cache to reflect changes in groups (e.g. the group
  // name). Through `.all`, not `detail`: `rows` and `fields` live under the
  // `tables` prefix, but **not** under `tables.detail` — touching a
  // field changes the column the already loaded rows draw. Serves both
  // mutations (table field and group field).
  const onUpdateSuccess = async (
    response: WorkspaceFieldShowResponse,
    client: QueryClient,
  ): Promise<void> => {
    await invalidateResources(client, [['tables']])
    handleUpdateSuccess(response)
  }

  const update = useFieldUpdateMutation({
    onSuccess: (response, _variables, _onMutateResult, { client }) =>
      onUpdateSuccess(response, client),
    onError: (error, variables) =>
      handleUpdateError(error, () => update.mutate(variables)),
  })

  const updateGroupField = useGroupFieldUpdateMutation({
    onSuccess: (updated, _variables, _onMutateResult, { client }) =>
      onUpdateSuccess(updated, client),
    onError: (error, variables) =>
      handleUpdateError(error, () => updateGroupField.mutate(variables)),
  })

  async function onValid(value: FieldUpdateFormValues): Promise<void> {
    if (update.status === 'pending' || updateGroupField.isPending) return

    // The validator already rejects an empty type; the guard exists so the payload
    // gets the enum without a cast.
    const type = value.type
    if (!type) return

    let required = value.required
    if (value.trashed) required = false

    const category = value.category ?? []

    const payload: Merge<
      Partial<WorkspaceFieldShowResponse>,
      { trashed?: boolean }
    > = {
      ...buildFieldPayloadBase(value),
      type,
      required,
      category,
      trashed: value.trashed,
    }

    // slug is the "url"/technical key, editable only on non-native fields. Native
    // fields have a fixed camelCase slug (ignored by the backend) and it must not be
    // sent so as not to fail the update kebab-case validation.
    if (!data.native) payload.slug = value.slug

    if (groupSlug) {
      await updateGroupField.mutateAsync({
        tableSlug: slug,
        groupSlug,
        fieldId: data._id,
        data: payload,
      })
    } else {
      await update.mutateAsync({ slug, fieldId: data._id, body: payload })
    }
  }

  const isPending = update.status === 'pending' || updateGroupField.isPending

  return (
    <>
      <FormShellForm
        className="min-h-0 overflow-auto"
        data-testid="field-update-form"
        onSubmit={detached(form.handleSubmit(onValid))}
      >
        <FieldFieldsUpdate
          form={form}
          isPending={isPending}
          mode="edit"
          tableSlug={slug}
          table={table}
          targetField={data}
          isLocked={data.locked ?? false}
          isNative={data.native ?? false}
          isGroupField={Boolean(groupSlug)}
        />
      </FormShellForm>

      <FormShellFooter>
        <FormShellDiscard
          pending={isPending}
          onClick={() => {
            form.reset()
            goToDetail()
          }}
        />
        <FormShellSubmit
          data-testid="field-update-submit-btn"
          pending={isPending}
        />
      </FormShellFooter>
    </>
  )
}
