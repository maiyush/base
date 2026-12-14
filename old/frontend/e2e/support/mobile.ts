import type { Page } from '@playwright/test'

import { expect, test } from './test'

/**
 * No horizontal scroll and touch targets per WCAG 2.2 2.5.8 (AA, "Target Size (Minimum)"):
 * 24x24 px target, with the standard's exceptions the app uses --
 * - **inline**: link inside a sentence, sized by the text line ("Criar conta",
 *   "Esqueceu a senha?");
 * - **user agent control**: the native 1x1 `<input type=checkbox>` hidden behind the `role=checkbox`
 *   (does not receive the touch);
 * - **spacing**: a smaller target is accepted if the 24 px circle centered on it touches no other target
 *   nor the circle of another small target.
 * The target includes the `::after` that enlarges the touch area (shadcn pattern), which is where the touch lands.
 * Before, the check counted all three as failures (FE-096) and lists what remains.
 */
export async function mobileChecks(page: Page, screen: string): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect
    .soft(width, `${screen}: sem rolagem horizontal (scrollWidth ${width})`)
    .toBeLessThanOrEqual(375)
  const small = await page.evaluate(() => {
    type T = { el: HTMLElement; r: DOMRect; label: string }
    const targets: Array<T> = []
    document
      .querySelectorAll(
        'button, a[href], [role="button"], input[type="checkbox"], [role="checkbox"]',
      )
      .forEach((node) => {
        if (!(node instanceof HTMLElement)) return
        const el = node
        const r = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        if (r.width === 0 || r.height === 0 || style.visibility === 'hidden')
          return
        if (
          r.right < 0 ||
          r.left > window.innerWidth ||
          r.bottom < 0 ||
          r.top > window.innerHeight
        )
          return
        // Hidden native control (sr-only / opacity 0 / no events): the touch goes to the role=checkbox.
        if (
          style.pointerEvents === 'none' ||
          Number(style.opacity) === 0 ||
          (r.width <= 1 && r.height <= 1)
        )
          return
        if (el.closest('[aria-hidden="true"], [inert]')) return
        const label =
          el.getAttribute('aria-label') ??
          el.innerText.trim().slice(0, 20) ??
          el.tagName
        // Touch area enlarged by an absolute `::after` with a negative inset (shadcn pattern of
        // SidebarMenuAction and of the document index): the target is the pseudo, as the standard measures.
        const after = getComputedStyle(el, '::after')
        let box = r
        if (
          after.content !== 'none' &&
          after.display !== 'none' &&
          after.position === 'absolute'
        ) {
          const grow = (v: string): number => Math.max(0, -(parseFloat(v) || 0))
          box = new DOMRect(
            r.left - grow(after.left),
            r.top - grow(after.top),
            r.width + grow(after.left) + grow(after.right),
            r.height + grow(after.top) + grow(after.bottom),
          )
        }
        targets.push({ el, r: box, label })
      })
    // Link inside a sentence: inline and with outside text in the same block.
    const inSentence = (t: T): boolean => {
      if (t.el.tagName !== 'A') return false
      const parent = t.el.parentElement
      if (!parent) return false
      const own = t.el.textContent ?? ''
      const rest = (parent.textContent ?? '').replace(own, '').trim()
      return rest.length > 0 && getComputedStyle(parent).display !== 'flex'
    }
    const center = (r: DOMRect): [number, number] => [
      r.left + r.width / 2,
      r.top + r.height / 2,
    ]
    const distToRect = ([x, y]: [number, number], r: DOMRect): number => {
      const dx = Math.max(r.left - x, 0, x - r.right)
      const dy = Math.max(r.top - y, 0, y - r.bottom)
      return Math.hypot(dx, dy)
    }
    const isSmall = (t: T): boolean => t.r.width < 24 || t.r.height < 24
    const out: Array<string> = []
    for (const t of targets) {
      if (!isSmall(t) || inSentence(t)) continue
      const c = center(t.r)
      const crowded = targets.some((o) => {
        if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) return false
        if (isSmall(o)) {
          const [ox, oy] = center(o.r)
          return Math.hypot(c[0] - ox, c[1] - oy) < 24
        }
        return distToRect(c, o.r) < 12
      })
      if (crowded)
        out.push(
          `${t.label} ${Math.round(t.r.width)}x${Math.round(t.r.height)}`,
        )
    }
    return out
  })
  if (small.length)
    test.info().annotations.push({
      type: 'achado-baixa',
      description: `${screen}: alvos de toque < 24 px sem espaco: ${small.slice(0, 12).join('; ')}`,
    })
  expect
    .soft(
      small,
      `${screen}: alvos de toque < 24 px sem o espacamento da WCAG 2.5.8`,
    )
    .toEqual([])
}
