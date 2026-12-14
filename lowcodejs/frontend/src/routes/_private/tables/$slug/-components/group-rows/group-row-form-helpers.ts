import type { UseMutationOptions } from '@tanstack/react-query'
import { toast } from 'sonner'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { FIELD_TYPE } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import {
  defaultIds,
  defaultText,
  formIds,
  formItems,
  formStorages,
  optionId,
  toPayloadIds,
  toPayloadText,
} from '#/lib/row-form-value'
import {
  isRowDocument,
  isStorageDocument,
  isText,
  readItemId,
  readItems,
  readOption,
  readText,
} from '#/lib/row-read'
import type { RowFormFieldValue, RowValues } from '#/lib/table'
import { textOf } from '#/lib/text-of'
import type {
  RowFieldGroupItem,
  WorkspaceFieldShowResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
} from '@lowcodejs/shared'

/**
 * The value that came from the API turning into the value the form accepts.
 *
 * `value` arrives as `RowFieldValue` — the group item comes from the read row, and the
 * field slug only exists at runtime. The **return** is the shape that field type
 * has in the form.
 */
function transformFieldValueForEdit(
  value: WorkspaceRowFieldValueResponse,
  field: WorkspaceFieldShowResponse,
): RowFormFieldValue {
  if (value === null || value === undefined) {
    return getFieldDefault(field)
  }

  switch (field.type) {
    case FIELD_TYPE.TEXT_SHORT:
    case FIELD_TYPE.TEXT_LONG:
    case FIELD_TYPE.DATE:
      return readText(value) ?? ''

    case FIELD_TYPE.DROPDOWN:
    case FIELD_TYPE.CATEGORY: {
      return readItems(value).filter(isText)
    }

    case FIELD_TYPE.FILE: {
      return { files: [], storages: readItems(value).filter(isStorageDocument) }
    }

    case FIELD_TYPE.RELATIONSHIP: {
      const relConfig = field.relationship
      const labelField = relConfig?.field.slug ?? '_id'

      return readItems(value)
        .filter(isRowDocument)
        .map((row) => ({
          value: row._id,
          label: textOf(row[labelField] ?? row._id),
        }))
    }

    case FIELD_TYPE.USER: {
      return readItems(value).map(readOption)
    }

    case FIELD_TYPE.USER_GROUP: {
      return readItems(value).map(readItemId)
    }

    default:
      return readText(value) ?? ''
  }
}

function getFieldDefault(field: WorkspaceFieldShowResponse): RowFormFieldValue {
  switch (field.type) {
    case FIELD_TYPE.TEXT_SHORT:
    case FIELD_TYPE.TEXT_LONG:
    case FIELD_TYPE.DATE:
      return defaultText(field) ?? ''
    case FIELD_TYPE.DROPDOWN:
    case FIELD_TYPE.CATEGORY:
    case FIELD_TYPE.USER_GROUP:
      return defaultIds(field)
    case FIELD_TYPE.RELATIONSHIP:
    case FIELD_TYPE.USER:
      return defaultIds(field).map((id) => ({
        value: id,
        label: '',
      }))
    case FIELD_TYPE.FILE:
      return { storages: [], files: [] }
    default:
      return ''
  }
}

/** The editable fields of the group item: no nested group nor system natives. */
export function groupFormFields(
  group: WorkspaceTableGroupResponse | undefined,
): Array<WorkspaceFieldShowResponse> {
  return (group?.fields ?? []).filter(
    (f): f is WorkspaceFieldShowResponse =>
      !!f &&
      f.type !== FIELD_TYPE.FIELD_GROUP &&
      f.type !== FIELD_TYPE.IDENTIFIER &&
      f.type !== FIELD_TYPE.STATUS &&
      f.type !== FIELD_TYPE.TRASHED_AT &&
      !f.trashed,
  )
}

/** The item form initial values: the read item or the defaults. */
export function buildGroupRowDefaults(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  item: WorkspaceRowShowResponse | null | undefined,
): RowValues {
  const defaults: RowValues = {}
  for (const field of fields) {
    if (item) {
      defaults[field.slug] = transformFieldValueForEdit(item[field.slug], field)
    } else {
      defaults[field.slug] = getFieldDefault(field)
    }
  }
  return defaults
}

type GroupRowVariables = {
  readonly tableSlug: string
  readonly rowId: string
  readonly groupSlug: string
}

/**
 * The end of every group item write (Sheet, inline, remove): invalidates the
 * list and the parent, the toast when there is one, and the error through `handleApiError`.
 */
export function groupRowWriteOptions<TData, TPayload extends GroupRowVariables>(
  context: string,
  done: {
    readonly toast?: readonly [string, string]
    readonly onSuccess?: (data: TData) => void
  } = {},
): Omit<UseMutationOptions<TData, HTTPError, TPayload>, 'mutationFn'> {
  return {
    async onSuccess(
      data,
      variables,
      _onMutateResult,
      { client },
    ): Promise<void> {
      await invalidateResources(client, [
        [
          'groupRows',
          variables.tableSlug,
          variables.rowId,
          variables.groupSlug,
        ],
      ])
      if (done.toast) {
        const [title, description] = done.toast
        toast.success(title, { description })
      }
      done.onSuccess?.(data)
    },
    onError(error): void {
      handleApiError(error, { context })
    },
  }
}

/** A single-value field keeps the first id; the multiple one, all. */
function byMultiple(
  field: WorkspaceFieldShowResponse,
  ids: ReadonlyArray<string>,
): Array<string> {
  if (field.multiple) return [...ids]
  return ids.slice(0, 1)
}

export function buildGroupRowPayload(
  values: RowValues,
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): RowFieldGroupItem {
  const payload: RowFieldGroupItem = {}

  for (const field of fields) {
    const value = values[field.slug]

    switch (field.type) {
      case FIELD_TYPE.TEXT_SHORT:
      case FIELD_TYPE.TEXT_LONG:
        payload[field.slug] = toPayloadText(value)
        break
      case FIELD_TYPE.DROPDOWN:
      case FIELD_TYPE.CATEGORY:
      case FIELD_TYPE.USER_GROUP: {
        payload[field.slug] = byMultiple(field, formIds(value))
        break
      }
      case FIELD_TYPE.DATE:
        payload[field.slug] = toPayloadText(value)
        break
      case FIELD_TYPE.FILE: {
        const ids = formStorages(value).map((s) => s._id)
        payload[field.slug] = byMultiple(field, ids)
        break
      }
      case FIELD_TYPE.RELATIONSHIP:
      case FIELD_TYPE.USER: {
        payload[field.slug] = byMultiple(
          field,
          toPayloadIds(formItems(value).map((option) => optionId(option))),
        )
        break
      }
      default:
        payload[field.slug] = toPayloadText(value)
    }
  }

  return payload
}
