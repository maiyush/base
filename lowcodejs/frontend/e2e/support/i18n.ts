import type { Locator, Page } from '@playwright/test'

import { defined } from './narrow'

export const ENGLISH = [
  'Loading',
  'Error',
  'Submit',
  'Cancel',
  'Upload',
  'Ready',
  'Preview',
  'Write',
  'toggle',
  'Relationships',
  'Close',
  'Sidebar',
]

/** Visible English words (text + aria-label + title) on the current screen. */
export async function englishOn(page: Page): Promise<Array<string>> {
  return page.evaluate((words) => {
    const found = new Set<string>()
    const texts: Array<string> = [document.body.innerText]
    document
      .querySelectorAll('[aria-label],[title],[placeholder]')
      .forEach((el) => {
        for (const a of ['aria-label', 'title', 'placeholder']) {
          const v = el.getAttribute(a)
          if (v) texts.push(v)
        }
      })
    for (const t of texts)
      for (const w of words) if (new RegExp(`\\b${w}\\b`).test(t)) found.add(w)
    return [...found]
  }, ENGLISH)
}

export const msg = (page: Page, text: string | RegExp): Locator =>
  page.getByText(text, { exact: typeof text === 'string' }).first()

/**
 * No frontend form produces these messages: what is checked is that the global provider
 * (validator-messages.ts) carries the exact map text. Each id with the reason.
 */
export const UNREACHABLE: Record<string, string> = {
  // unreachable from the screen: every numeric input is type=number and turns invalid text into null before VineJS
  'F-VAL-009': 'number',
  // unreachable from the screen: switches and toggles only produce true/false
  'F-VAL-010': 'boolean',
  // unreachable from the screen: objects (label, relationship, visibility...) are built by the screen code, never typed
  'F-VAL-012': 'object',
  // unreachable from the screen: rules unused by any form validator (MAP 13.16.2 "sem uso")
  'F-VAL-014': 'literal',
  'F-VAL-015': 'union',
  'F-VAL-016': 'unionOfTypes',
  'F-VAL-018': 'accepted',
  'F-VAL-020': 'url',
  'F-VAL-021': 'uuid',
  'F-VAL-023': 'alpha',
  'F-VAL-024': 'alphaNumeric',
  'F-VAL-025': 'in',
  'F-VAL-026': 'notIn',
  'F-VAL-029': 'fixedLength',
  'F-VAL-030': 'notEmpty',
  'F-VAL-031': 'distinct',
  'F-VAL-034': 'range',
  'F-VAL-035': 'positive',
  'F-VAL-036': 'negative',
  'F-VAL-038': 'decimal',
  'F-VAL-039': 'date',
  'F-VAL-040': 'after',
  'F-VAL-041': 'before',
  'F-VAL-042': 'afterField',
  'F-VAL-043': 'beforeField',
  'F-VAL-044': 'file.size',
  'F-VAL-045': 'file.extname',
  'F-VAL-047': 'slugs.regex',
  'F-VAL-049': 'id.regex',
  'F-VAL-050': 'key.regex',
  'F-VAL-052': 'responseFields.array.minLength',
  'F-VAL-057': 'confirm.confirmed',
  'F-VAL-059': 'passwordConfirmation.confirmed',
  'F-VAL-064': 'page.min',
  'F-VAL-065': 'page.withoutDecimals',
  'F-VAL-066': 'perPage.min',
  'F-VAL-067': 'perPage.max',
  'F-VAL-068': 'perPage.withoutDecimals',
  'F-VAL-070': 'array.maxLength',
  'F-VAL-071': 'array.notEmpty',
  'F-VAL-072': 'array.distinct',
  'F-VAL-073': 'ids.array.minLength',
  'F-VAL-074': 'groups.array.minLength',
  'F-VAL-076': 'parts.array.minLength',
  'F-VAL-077': 'items.array.minLength',
  // unreachable from the screen: vine.record only in TableDetailFormValidator.permissions/RowDataValidator, built by the code
  'F-VAL-017': 'record',
  // unreachable from the screen: `_id.regex` only in body/params validators (relationship.table._id comes from a select)
  'F-VAL-048': '_id.regex',
  // unreachable from the screen: the menu rule reports `requiredForMenuType`/`extensionRequired` (F-VAL-078/079), not these keys
  'F-VAL-061': 'url.required',
  'F-VAL-062': 'html.required',
  'F-VAL-063': 'extension.required',
}

/** Unreachable texts and labels of MAP 13.16 missing from the code, and the ids that have a row in the map. */
export function mapGaps(
  section: string,
  src: string,
): { faltando: Array<string>; vistos: Set<string> } {
  const faltando: Array<string> = []
  const vistos = new Set<string>()
  for (const m of section.matchAll(
    // The TEST-PLAN tables are prettier-aligned: the cells are padded with spaces.
    /^\| \*\*(F-VAL-\d{3})\*\* \| `([^`]+)` +\| ([^|]+) \|/gm,
  )) {
    const [, id, key, message] = m
    if (!id || !(id in UNREACHABLE)) continue
    vistos.add(id)
    const literal = defined((message ?? '').trim().split('{{')[0]).trim()
    if (!src.includes(`${key}`) || !src.includes(literal))
      faltando.push(`${id} (${key}): ${literal}`)
  }
  for (const m of section.matchAll(
    /^- \*\*(F-VAL-0(?:89|92|93|95))\*\* — ([\s\S]*?)(?=\n- \*\*F-VAL|\n####|\n\n)/gm,
  )) {
    const [, id, body] = m
    vistos.add(defined(id))
    for (const lbl of (body ?? '').matchAll(/"([^"]+)"/g))
      if (!src.includes(`'${lbl[1]}'`) && !src.includes(`"${lbl[1]}"`))
        faltando.push(`${id}: rotulo "${lbl[1]}"`)
  }
  return { faltando, vistos }
}
