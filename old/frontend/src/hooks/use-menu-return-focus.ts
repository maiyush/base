import { createIsomorphicFn } from '@tanstack/react-start'
import * as React from 'react'

import { targetHTMLElement } from '#/lib/dom-target'
import type { Merge } from '@lowcodejs/shared'

/** The menu button whose menu is open right now (client only). */
const openMenuTrigger = createIsomorphicFn()
  .client((): HTMLElement | null => {
    return targetHTMLElement(
      document.querySelector('[aria-haspopup="menu"][aria-expanded="true"]'),
    )
  })
  .server((): HTMLElement | null => null)

/** What a dialog opened from a menu item receives from `useMenuDialog`. */
export type MenuOpenedDialog<THandle> = {
  readonly handle: THandle
  /** The `finalFocus` of the popup: the menu button the item lived in. */
  readonly finalFocus: () => HTMLElement | true
}

export type MenuDialog<THandle> = Merge<
  MenuOpenedDialog<THandle>,
  {
    /** The menu item's `onClick`: remembers the menu button, then opens. */
    readonly open: () => void
  }
>

/**
 * Opens a Dialog/Sheet/AlertDialog from a menu item through its handle, with
 * no trigger in the tree, and sends keyboard focus back to the menu button on
 * close.
 *
 * Opened without a trigger, Base UI has nothing to return focus to: the item
 * that was clicked is gone with the menu. `open()` runs inside the item's
 * `onClick`, while the menu is still open, so the button of the open menu is
 * still the one marked `aria-expanded="true"`.
 *
 * `createHandle` is `createDialogHandle` (Dialog, Sheet) or
 * `createConfirmHandle` (AlertDialog); the handle lives in `useState`, never
 * at module scope, so SSR requests do not share one store.
 */
export function useMenuDialog<
  THandle extends { open: (triggerId: null) => void },
>(createHandle: () => THandle): MenuDialog<THandle> {
  const [handle] = React.useState(createHandle)
  const returnRef = React.useRef<HTMLElement | null>(null)

  const open = (): void => {
    returnRef.current = openMenuTrigger()
    handle.open(null)
  }

  const finalFocus = (): HTMLElement | true => {
    const element = returnRef.current
    if (element && element.isConnected) return element
    return true
  }

  return { handle, open, finalFocus }
}
