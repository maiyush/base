import { toast } from 'sonner'

import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useFieldUpdateMutation } from '#/integrations/tanstack-query/mutations/field'
import { buildListFieldPayload } from '#/lib/kanban-helpers'
import type { FieldMap } from '#/lib/kanban-helpers'
import { uuid } from '#/lib/uuid'
import { m } from '#/paraglide/messages.js'

import type { AddListValues } from '../kanban/kanban-add-list-dialog'

type UseKanbanListOptionsParams = {
  readonly tableSlug: string
  readonly fields: FieldMap
}

type KanbanListOptions = {
  readonly addListOption: ReturnType<typeof useFieldUpdateMutation>
  readonly updateListOption: ReturnType<typeof useFieldUpdateMutation>
  readonly onValidAddList: (value: AddListValues) => Promise<void>
}

/** The writes on the list field options: a new column and the edit of an existing one. */
export function useKanbanListOptions({
  tableSlug,
  fields,
}: UseKanbanListOptionsParams): KanbanListOptions {
  // The columns come from the table fields: without invalidating the detail, the new
  // column, the name, the indicator and the list order only showed with F5.
  function listOptionWrite(
    success: [string, string],
    failure: [string, string],
  ): Parameters<typeof useFieldUpdateMutation>[0] {
    return {
      async onSuccess(
        _data,
        _variables,
        _onMutateResult,
        { client },
      ): Promise<void> {
        await invalidateResources(client, [['table', tableSlug]])
        toast.success(success[0], { description: success[1] })
      },
      onError(): void {
        toast.error(failure[0], { description: failure[1] })
      },
    }
  }

  const addListOption = useFieldUpdateMutation(
    listOptionWrite(
      [m.views_kanban_list_added(), m.views_kanban_list_added_description()],
      [
        m.views_kanban_list_add_error(),
        m.views_kanban_list_add_error_description(),
      ],
    ),
  )

  async function onValidAddList(value: AddListValues): Promise<void> {
    const label = value.label.trim()
    if (!label || addListOption.status === 'pending') return
    if (!fields.list) return

    // The new column goes into the field options list: the field PUT requires the
    // whole field, and `buildListFieldPayload` builds the rest without changing anything.
    await addListOption.mutateAsync({
      slug: tableSlug,
      fieldId: fields.list._id,
      body: buildListFieldPayload(fields.list, [
        ...fields.list.dropdown,
        {
          id: uuid(),
          label,
          color: value.color ?? null,
        },
      ]),
    })
  }

  const updateListOption = useFieldUpdateMutation(
    listOptionWrite(
      [
        m.views_kanban_list_updated(),
        m.views_kanban_list_updated_description(),
      ],
      [
        m.views_kanban_list_update_error(),
        m.views_kanban_list_update_error_description(),
      ],
    ),
  )

  return { addListOption, updateListOption, onValidAddList }
}
