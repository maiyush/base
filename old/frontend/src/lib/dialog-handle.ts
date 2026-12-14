import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'

import { targetElement } from './dom-target'

/**
 * Opens a `Dialog` or a `Sheet` **without a trigger in the tree**.
 *
 * It exists because `triggerRef.current?.click()` **does not work** when the dialog
 * mounts in the same commit in which the click is fired, and it fails silently, which
 * is the worst possible outcome.
 *
 * Base UI's `Dialog.Trigger` only gets `onClick` on a render **after** the one
 * that mounts it: the `floatingRootContext` is published to the store by a *layout*
 * effect of the `Root`, and the `Trigger` reads it through a `useSyncExternalStore` that only
 * subscribes in a *passive* effect. Whoever calls `ref.click()` from inside a parent
 * effect fires **before** that second render, and hits a `<button>` still
 * without a handler.
 *
 * That reaches exactly the "dynamic target" design (`{target && <X
 * key={nonce} />}` or `<X key={nonce} />`), because there the trigger has just
 * mounted **every** time. Measured with real React, jsdom and Base UI: with `key`, the
 * programmatic click does not open; without `key`, it opens.
 *
 * `handle.open(null)` calls `store.setOpen(true)` directly, with no DOM event and
 * without waiting for any context.
 *
 * ```tsx
 * // `useState` with a lazy initializer, never module scope: on SSR a
 * // module handle would be a single store shared across requests.
 * const [handle] = React.useState(createDialogHandle);
 *
 * React.useEffect(() => {
 *   if (target) handle.open(null);
 * }, [target, handle]);
 *
 * <MyDialog key={nonce} handle={handle} />
 * ```
 *
 * **Whoever opens by user click stays on the `ref`**: there the trigger has been
 * mounted for a long time, and `dialog-pattern` applies as is.
 *
 * **A destructive confirmation does not use this handle**: `AlertDialog` needs
 * `createConfirmHandle` (`components/common/confirm-dialog`), which is born with
 * `role: 'alertdialog'` and `disablePointerDismissal`. Passing the Dialog handle
 * to an AlertDialog would make the alert close on outside click.
 */
export const createDialogHandle = DialogPrimitive.createHandle

export type DialogHandle = ReturnType<typeof createDialogHandle>

type OpenChangeDetails = {
  reason: string
  event: Event
  trigger: Element | undefined
  cancel: () => void
}

/**
 * The Dialog/Sheet `onOpenChange` that does **not** close when the "outside click"
 * lands on a portal popup that belongs to the content (combobox option, mention
 * popup...). The popup leaves the `Content` through the portal, and without canceling the click
 * on it the dialog closes mid-pick. In Base UI the close arrives through the
 * Root, with the reason and a `cancel()`.
 *
 * The Sheet's own dimmed backdrop also lives in a portal: it never
 * holds the dialog open, or the outside click would never close it.
 */
export function keepOpenOnPressIn(
  selector: string,
): (open: boolean, details: OpenChangeDetails) => void {
  return (open, details) => {
    if (open) return
    if (details.reason !== 'outside-press') return

    // Click inside a portal: the event target; without it, Base UI's.
    const target =
      targetElement(details.event.target) ?? targetElement(details.trigger)

    if (target?.closest('[data-slot="sheet-overlay"]')) return
    if (target?.closest(selector)) details.cancel()
  }
}
