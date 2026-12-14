import type { ConfirmHandle } from '#/components/common/confirm-dialog'
import { createConfirmHandle } from '#/components/common/confirm-dialog'
import { useRequestedTarget } from '#/hooks/use-open-on-request'
import type { RequestedTarget } from '#/hooks/use-open-on-request'

/** The target of one of the three confirmations, the handle that opens it and `request`. */
export type TrashTarget<T> = {
  readonly target: RequestedTarget<T> | null
  readonly handle: ConfirmHandle
  readonly request: (item: T) => void
}

/**
 * The three row targets of a list with trash: send, restore and
 * delete permanently. They were three `useRequestedTarget` written out in each
 * table (users, groups, menus).
 *
 * **Handle and not `ref.click()`**: the confirmation mounts along with the target,
 * and a freshly mounted trigger has no `onClick` yet; see `createConfirmHandle`.
 */
export function useTrashTargets<T>(): {
  readonly trash: TrashTarget<T>
  readonly restore: TrashTarget<T>
  readonly remove: TrashTarget<T>
} {
  const trash = useRequestedTarget<T, ConfirmHandle>(createConfirmHandle)
  const restore = useRequestedTarget<T, ConfirmHandle>(createConfirmHandle)
  const remove = useRequestedTarget<T, ConfirmHandle>(createConfirmHandle)

  return { trash, restore, remove }
}

/**
 * Pinning of the selection and actions columns: both only exist for whoever
 * can send to the trash, so they only enter in that case.
 */
export function trashColumnPinning(canTrash: boolean): {
  start: Array<string>
  end: Array<string>
} {
  const start: Array<string> = []
  const end: Array<string> = []
  if (canTrash) {
    start.push('_select')
    end.push('_actions')
  }

  return { start, end }
}
