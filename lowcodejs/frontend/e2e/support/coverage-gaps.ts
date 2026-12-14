import type { Page } from '@playwright/test'

import { inventory } from './inventory'
import type { Item } from './inventory'

/**
 * Complements the coverage recorder of `support/fixtures.ts` (which cannot be edited) in two
 * spots it does not see, always from a real interaction on screen:
 *
 * 1. `ConfirmDialogTitle` rewrites the `data-slot` to `confirm-dialog-title`
 *    (components/common/confirm-dialog/confirm-dialog-header.tsx); the recorder only watches
 *    `alert-dialog-title`, so no app AlertDialog was recorded on open.
 * 2. The Base UI Select fires no `input`/`change` when picking an option, and fields whose `Field`
 *    swaps the `data-slot` (e.g. `field-menu-combobox`) end up without a label. Here picking the option
 *    (pointerdown on a `role=option` with the trigger open) and typing record the field label.
 *
 * Ideally this moves into the recorder in `fixtures.ts`; meanwhile, call it in `beforeEach`.
 */
export async function trackCoverageGaps(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const send = (kind: string, name: string | null | undefined): void => {
      const text = (name ?? '').replace(/\s+/g, ' ').trim()
      // function exposed by the fixtures.ts recorder (typed in window.d.ts)
      if (text && typeof window.__e2eCoverage === 'function')
        window.__e2eCoverage(kind, text)
    }
    const labelOf = (el: Element): string | null => {
      // Runs in the page (addInitScript): no helper from this module reaches it.
      const labels: unknown = Reflect.get(el, 'labels')
      if (labels instanceof NodeList) {
        const own = labels[0]?.textContent
        if (own) return own
      }
      // The closest Field that has a label (InputGroup is role=group too, without a label).
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (!p.matches('[data-slot="field"], [role="group"]')) continue
        const l = p.querySelector(
          '[data-slot="field-label"], [data-slot="label"], label',
        )?.textContent
        if (l) return l
      }
      return el.getAttribute('aria-label')
    }

    new MutationObserver(() => {
      document
        .querySelectorAll<HTMLElement>('[data-slot="confirm-dialog-title"]')
        .forEach((el) => {
          if (el.dataset.e2eGapSeen) return
          el.dataset.e2eGapSeen = '1'
          send('alert-dialog', el.textContent)
        })
    }).observe(document, { childList: true, subtree: true })

    document.addEventListener(
      'pointerdown',
      (e) => {
        if (
          !(e.target instanceof Element) ||
          !e.target.closest('[role="option"]')
        )
          return
        const trigger = document.querySelector(
          '[role="combobox"][aria-expanded="true"]',
        )
        if (trigger) send('campo', labelOf(trigger))
      },
      true,
    )

    // Selector field that is a button opening a picker dialog (e.g. doc-transcription "Modelo OpenAI"):
    // the button is the control labeled by FieldLabel and fires no input/change.
    document.addEventListener(
      'pointerdown',
      (e) => {
        let btn
        if (e.target instanceof Element)
          btn = e.target.closest('button[aria-haspopup="dialog"]')
        else btn = null
        if (!(btn instanceof HTMLButtonElement)) return
        const label = btn.labels[0]?.textContent
        if (label) send('campo', label)
      },
      true,
    )

    // Typing in a field the recorder does not label (Field with its own data-slot).
    document.addEventListener(
      'input',
      (e) => {
        const el = e.target
        if (!(el instanceof Element)) return
        const labels: unknown = Reflect.get(el, 'labels')
        let firstLabel: Node | undefined
        if (labels instanceof NodeList) firstLabel = labels[0]
        const recorded =
          firstLabel ??
          el
            .closest('[data-slot="field"]')
            ?.querySelector('[data-slot="field-label"], [data-slot="label"]') ??
          el.getAttribute('aria-label')
        if (!recorded) send('campo', labelOf(el))
      },
      true,
    )
  })
}

export type Seen = { kind: string; name: string; flow: string }

export function uncovered(
  kind: string,
  seen: Array<Seen>,
  exceptions: Record<string, string>,
): Array<string> {
  const all = inventory().filter((i: Item) => i.kind === kind && !i.dynamic)
  const got = seen.filter(
    (s) => s.kind === kind || (kind === 'alert-dialog' && s.kind === 'dialog'),
  )
  return all
    .filter((i) => !exceptions[`${i.kind}|${i.name}`])
    .filter((i) => !got.some((s) => i.pattern.test(s.name)))
    .map((i) => `${i.name}  (${i.file})`)
}
