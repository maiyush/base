import type { QueryKey, UseMutationOptions } from '@tanstack/react-query'
import { toast } from 'sonner'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

type WriteOptions<TData, TPayload> = Omit<
  UseMutationOptions<TData, HTTPError, TPayload>,
  'mutationFn'
>

type IdsPayload = { ids: Array<string> }

/**
 * The common end of a list write: invalidates by the `.all` prefix with
 * `await` (keeps `isPending` until the refetch), success toast and
 * `handleApiError` on error. The `client` comes from the callback itself, so there is no
 * `useQueryClient()` in the caller. `onDone` runs after the toast.
 */
export function writeFeedback<TData, TPayload>(
  queryKey: QueryKey,
  toastFor: (result: TData) => [string, string],
  context: string,
  onDone?: () => void,
): WriteOptions<TData, TPayload> {
  return {
    async onSuccess(
      result,
      _variables,
      _onMutateResult,
      { client },
    ): Promise<void> {
      await client.invalidateQueries({ queryKey })
      const [title, description] = toastFor(result)
      toast.success(title, { description })
      onDone?.()
    },
    onError(error): void {
      handleApiError(error, { context })
    },
  }
}

/** The list resources with bulk trash. */
export type TrashResource = 'user' | 'group' | 'menu'

type TrashCopy = Readonly<{
  trashedMany: (count: number) => string
  trashedManyDescription: () => string
  trashManyError: () => string
  restoredMany: (count: number) => string
  restoredManyDescription: () => string
  restoreManyError: () => string
  deletedMany: (count: number) => string
  deletedManyDescription: () => string
  deleteManyError: () => string
  trashedOne: () => string
  trashedOneDescription: () => string
  trashOneError: () => string
  restoredOne: () => string
  restoredOneDescription: () => string
  restoreOneError: () => string
  deletedOne: () => string
  deletedOneDescription: () => string
  deleteOneError: () => string
  emptiedDescription: () => string
  emptyError: () => string
}>

/**
 * The text of each resource with trash, a whole sentence per key: the
 * noun concatenated in the sentence does not agree in gender and number in the three
 * languages (_standards/i18n.md §2).
 */
const TRASH_COPY = {
  user: {
    trashedMany: (count): string =>
      m.kit_trash_feedback_users_trashed_many({ count }),
    trashedManyDescription: m.kit_trash_feedback_users_trashed_many_description,
    trashManyError: m.kit_trash_feedback_users_trash_many_error,
    restoredMany: (count): string =>
      m.kit_trash_feedback_users_restored_many({ count }),
    restoredManyDescription:
      m.kit_trash_feedback_users_restored_many_description,
    restoreManyError: m.kit_trash_feedback_users_restore_many_error,
    deletedMany: (count): string =>
      m.kit_trash_feedback_users_deleted_many({ count }),
    deletedManyDescription: m.kit_trash_feedback_users_deleted_many_description,
    deleteManyError: m.kit_trash_feedback_users_delete_many_error,
    trashedOne: m.kit_trash_feedback_users_trashed_one,
    trashedOneDescription: m.kit_trash_feedback_users_trashed_one_description,
    trashOneError: m.kit_trash_feedback_users_trash_one_error,
    restoredOne: m.kit_trash_feedback_users_restored_one,
    restoredOneDescription: m.kit_trash_feedback_users_restored_one_description,
    restoreOneError: m.kit_trash_feedback_users_restore_one_error,
    deletedOne: m.kit_trash_feedback_users_deleted_one,
    deletedOneDescription: m.kit_trash_feedback_users_deleted_one_description,
    deleteOneError: m.kit_trash_feedback_users_delete_one_error,
    emptiedDescription: m.kit_trash_feedback_users_emptied_description,
    emptyError: m.kit_trash_feedback_users_empty_error,
  },
  group: {
    trashedMany: (count): string =>
      m.kit_trash_feedback_groups_trashed_many({ count }),
    trashedManyDescription:
      m.kit_trash_feedback_groups_trashed_many_description,
    trashManyError: m.kit_trash_feedback_groups_trash_many_error,
    restoredMany: (count): string =>
      m.kit_trash_feedback_groups_restored_many({ count }),
    restoredManyDescription:
      m.kit_trash_feedback_groups_restored_many_description,
    restoreManyError: m.kit_trash_feedback_groups_restore_many_error,
    deletedMany: (count): string =>
      m.kit_trash_feedback_groups_deleted_many({ count }),
    deletedManyDescription:
      m.kit_trash_feedback_groups_deleted_many_description,
    deleteManyError: m.kit_trash_feedback_groups_delete_many_error,
    trashedOne: m.kit_trash_feedback_groups_trashed_one,
    trashedOneDescription: m.kit_trash_feedback_groups_trashed_one_description,
    trashOneError: m.kit_trash_feedback_groups_trash_one_error,
    restoredOne: m.kit_trash_feedback_groups_restored_one,
    restoredOneDescription:
      m.kit_trash_feedback_groups_restored_one_description,
    restoreOneError: m.kit_trash_feedback_groups_restore_one_error,
    deletedOne: m.kit_trash_feedback_groups_deleted_one,
    deletedOneDescription: m.kit_trash_feedback_groups_deleted_one_description,
    deleteOneError: m.kit_trash_feedback_groups_delete_one_error,
    emptiedDescription: m.kit_trash_feedback_groups_emptied_description,
    emptyError: m.kit_trash_feedback_groups_empty_error,
  },
  menu: {
    trashedMany: (count): string =>
      m.kit_trash_feedback_menus_trashed_many({ count }),
    trashedManyDescription: m.kit_trash_feedback_menus_trashed_many_description,
    trashManyError: m.kit_trash_feedback_menus_trash_many_error,
    restoredMany: (count): string =>
      m.kit_trash_feedback_menus_restored_many({ count }),
    restoredManyDescription:
      m.kit_trash_feedback_menus_restored_many_description,
    restoreManyError: m.kit_trash_feedback_menus_restore_many_error,
    deletedMany: (count): string =>
      m.kit_trash_feedback_menus_deleted_many({ count }),
    deletedManyDescription: m.kit_trash_feedback_menus_deleted_many_description,
    deleteManyError: m.kit_trash_feedback_menus_delete_many_error,
    trashedOne: m.kit_trash_feedback_menus_trashed_one,
    trashedOneDescription: m.kit_trash_feedback_menus_trashed_one_description,
    trashOneError: m.kit_trash_feedback_menus_trash_one_error,
    restoredOne: m.kit_trash_feedback_menus_restored_one,
    restoredOneDescription: m.kit_trash_feedback_menus_restored_one_description,
    restoreOneError: m.kit_trash_feedback_menus_restore_one_error,
    deletedOne: m.kit_trash_feedback_menus_deleted_one,
    deletedOneDescription: m.kit_trash_feedback_menus_deleted_one_description,
    deleteOneError: m.kit_trash_feedback_menus_delete_one_error,
    emptiedDescription: m.kit_trash_feedback_menus_emptied_description,
    emptyError: m.kit_trash_feedback_menus_empty_error,
  },
} satisfies Record<TrashResource, TrashCopy>

/**
 * Bulk trash, restore and delete of a list (`/menus`,
 * `/groups`, `/users`): the same three toasts, only the resource changes.
 */
export function bulkTrashFeedback(
  resource: TrashResource,
  queryKey: QueryKey,
): {
  trash: WriteOptions<{ modified: number }, IdsPayload>
  restore: WriteOptions<{ modified: number }, IdsPayload>
  remove: WriteOptions<{ deleted: number }, IdsPayload>
} {
  const copy = TRASH_COPY[resource]
  return {
    trash: writeFeedback(
      queryKey,
      (result) => [
        copy.trashedMany(result.modified),
        copy.trashedManyDescription(),
      ],
      copy.trashManyError(),
    ),
    restore: writeFeedback(
      queryKey,
      (result) => [
        copy.restoredMany(result.modified),
        copy.restoredManyDescription(),
      ],
      copy.restoreManyError(),
    ),
    remove: writeFeedback(
      queryKey,
      (result) => [
        copy.deletedMany(result.deleted),
        copy.deletedManyDescription(),
      ],
      copy.deleteManyError(),
    ),
  }
}

/**
 * Trash, restore and delete of **one** record through the list row:
 * the same three toasts of `bulkTrashFeedback`, in the singular. Each entry is
 * generic to match each resource's mutation (the payloads differ).
 */
export function singleTrashFeedback(
  resource: TrashResource,
  queryKey: QueryKey,
): {
  trash: <TData, TPayload>() => WriteOptions<TData, TPayload>
  restore: <TData, TPayload>() => WriteOptions<TData, TPayload>
  remove: <TData, TPayload>() => WriteOptions<TData, TPayload>
} {
  const copy = TRASH_COPY[resource]
  return {
    trash: () =>
      writeFeedback(
        queryKey,
        () => [copy.trashedOne(), copy.trashedOneDescription()],
        copy.trashOneError(),
      ),
    restore: () =>
      writeFeedback(
        queryKey,
        () => [copy.restoredOne(), copy.restoredOneDescription()],
        copy.restoreOneError(),
      ),
    remove: () =>
      writeFeedback(
        queryKey,
        () => [copy.deletedOne(), copy.deletedOneDescription()],
        copy.deleteOneError(),
      ),
  }
}

/** Emptying a list's trash: the same toast, only the resource changes. */
export function emptyTrashFeedback(
  resource: TrashResource,
  queryKey: QueryKey,
): WriteOptions<{ deleted: number }, void> {
  const copy = TRASH_COPY[resource]
  return writeFeedback(
    queryKey,
    (result) => [copy.deletedMany(result.deleted), copy.emptiedDescription()],
    copy.emptyError(),
  )
}
