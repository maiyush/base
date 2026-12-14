import { appendFileSync, mkdirSync } from 'node:fs'

import AxeBuilder from '@axe-core/playwright'
import { test as base, expect } from '@playwright/test'
import type { Page, Response, TestInfo } from '@playwright/test'

import { ACTORS } from './actors'
import { FreshState } from './fresh-state'
import { asText, typed } from './narrow'

export type CollectedError = {
  flowId: string
  test: string
  retry: number
  project: string
  kind:
    | 'console'
    | 'hydration'
    | 'pageerror'
    | 'requestfailed'
    | 'http'
    | 'toast-error'
    | 'error-screen'
    | 'dup-request'
  url: string // page URL at the moment
  detail: Record<string, unknown>
  expected: boolean
  at: string
}

type AllowRule = {
  kind?: CollectedError['kind']
  status?: number
  url?: RegExp
  code?: string
  text?: RegExp
}

export type ErrorCollector = {
  /** Declares an error expected by the flow (negative). */
  allow: (rule: AllowRule) => void
  /** Unexpected errors so far (for `expect.soft(errors.unexpected()).toEqual([])`). */
  unexpected: () => Array<CollectedError>
  all: () => Array<CollectedError>
}

/** What an expected noise helper needs from the collector: only `allow`. */
export type ErrorAllow = Pick<ErrorCollector, 'allow'>

// Texts of the app error screens. CHECK in
// frontend/src/components/common/route-status/ before running (see section 0.9).
const ERROR_SCREEN_PATTERNS = [
  /Algo deu errado/i,
  /Houve um problema/i,
  /Acesso negado/i,
  /Página não encontrada/i,
]

const HYDRATION =
  /hydrat|did not match|server rendered HTML|Text content does not match/i

function flowIdOf(title: string): string {
  return title.match(/^[A-Z]+(?:-[A-Z]+)*-\d+[a-z]?/)?.[0] ?? 'SEM-ID'
}

const OBSERVER_SCRIPT = `
(() => {
  const seen = new WeakSet();
  const screenPatterns = ${JSON.stringify(ERROR_SCREEN_PATTERNS.map((r) => r.source))}
    .map((s) => new RegExp(s, 'i'));
  function scan() {
    document.querySelectorAll('[data-sonner-toast]').forEach((el) => {
      if (seen.has(el)) return;
      const type = el.getAttribute('data-type');
      if (!type) return;
      seen.add(el);
      window.__e2eReport?.({ kind: 'toast', type, text: el.textContent?.trim() ?? '', url: location.href });
    });
    const main = document.querySelector('main') ?? document.body;
    // Only the title of the error screens (route-error, route-not-found, access-denied,
    // load-error), not the whole text: the error history list shows
    // messages like "Acesso negado" and was read as an error screen.
    const text = [...(main?.querySelectorAll('h1, h2, h3, [data-slot="empty-title"]') ?? [])]
      .map((el) => el.innerText ?? '')
      .join(' | ');
    for (const re of screenPatterns) {
      if (re.test(text) && !window.__e2eScreenReported?.[re.source]) {
        window.__e2eScreenReported = { ...(window.__e2eScreenReported ?? {}), [re.source]: true };
        window.__e2eReport?.({ kind: 'screen', pattern: re.source, text: text.slice(0, 500), url: location.href });
      }
    }
  }
  const start = () => {
    new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-type'] });
    scan();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
`

async function readEnvelope(res: Response): Promise<Record<string, unknown>> {
  try {
    const ct = res.headers()['content-type'] ?? ''
    if (!ct.includes('application/json')) return {}
    const body = typed<Record<string, unknown>>(await res.json())
    return { code: body.code, message: body.message, errors: body.errors }
  } catch {
    return {}
  }
}

export async function attachCollector(
  page: Page,
  testInfo: TestInfo,
): Promise<ErrorCollector> {
  const events: Array<CollectedError> = []
  const allowed: Array<AllowRule> = []
  const flowId = flowIdOf(testInfo.title)
  mkdirSync('e2e/results', { recursive: true })

  // The browser repeats every 4xx/5xx in the console ("Failed to load resource: ... status of N").
  // When the spec allows the `http`, that mirrored line is expected too.
  const consoleHttp = (
    e: CollectedError,
  ): { status: number; url: string } | null => {
    if (e.kind !== 'console') return null
    const m = asText(e.detail.text ?? '').match(
      /Failed to load resource: the server responded with a status of (\d+)/,
    )
    if (!m) return null
    const loc = e.detail.location
    let url = ''
    if (
      loc &&
      typeof loc === 'object' &&
      'url' in loc &&
      typeof loc.url === 'string'
    )
      url = loc.url
    return { status: Number(m[1]), url }
  }

  const matches = (e: CollectedError): boolean =>
    allowed.some((r) => {
      const mirror = consoleHttp(e)
      if (mirror && r.kind === 'http')
        return (
          (r.status === undefined || r.status === mirror.status) &&
          (!r.url || r.url.test(mirror.url))
        )
      return (
        (!r.kind || r.kind === e.kind) &&
        (r.status === undefined || r.status === e.detail.status) &&
        (!r.url || r.url.test(asText(e.detail.url ?? e.url))) &&
        (!r.code || r.code === e.detail.code) &&
        (!r.text ||
          r.text.test(asText(e.detail.text ?? e.detail.message ?? '')))
      )
    })

  const push = (
    kind: CollectedError['kind'],
    detail: Record<string, unknown>,
  ): void => {
    const e: CollectedError = {
      flowId,
      test: testInfo.titlePath.join(' > '),
      retry: testInfo.retry,
      project: testInfo.project.name,
      kind,
      url: page.url(),
      detail,
      expected: false,
      at: new Date().toISOString(),
    }
    e.expected = matches(e)
    events.push(e)
    appendFileSync('e2e/results/errors.jsonl', JSON.stringify(e) + '\n')
  }

  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    const text = msg.text()
    let kind: 'console' | 'hydration' = 'console'
    if (HYDRATION.test(text)) kind = 'hydration'
    push(kind, {
      type: msg.type(),
      text,
      location: msg.location(),
    })
  })

  page.on('pageerror', (err) =>
    push('pageerror', { message: err.message, stack: err.stack }),
  )

  page.on('requestfailed', (req) => {
    const errorText = req.failure()?.errorText ?? ''
    // A canceled navigation (route switch during the fetch) is not a defect.
    // The same holds for fetch/xhr in flight when the page navigates (goto, reload, location.assign),
    // and for the modules Vite dev was still serving to the document that left: a redirect in the middle of the
    // first load aborts hundreds of `<script type=module>`. A module that really fails does not
    // arrive as ERR_ABORTED: it becomes 404/ERR_FAILED here or a `pageerror` on import.
    // Images too: navigation cancels the logo/attachment the previous screen was still downloading (X-07 on
    // the phone). A really broken image arrives as 404/ERR_FAILED, not as ERR_ABORTED.
    if (
      errorText.includes('ERR_ABORTED') &&
      ['document', 'fetch', 'xhr', 'script', 'stylesheet', 'image'].includes(
        req.resourceType(),
      )
    )
      return
    push('requestfailed', {
      method: req.method(),
      url: req.url(),
      errorText,
      resourceType: req.resourceType(),
    })
  })

  // Duplicate requests: identical GET repeated within < 1 s **in the same document**.
  // A new load (goto, reload, location.assign) resets the count: the new document
  // needs to fetch what the previous one fetched, and that is not an app double request
  // (AUTH-04 flagged the `uiLogin` setup/status right after "Comecar").
  const recentGets = new Map<string, { at: number; count: number }>()
  page.on('request', (req) => {
    if (
      req.isNavigationRequest() &&
      req.resourceType() === 'document' &&
      req.frame() === page.mainFrame()
    ) {
      recentGets.clear()
      return
    }
    // A write (POST/PUT/PATCH/DELETE) justifies fetching again: the GET that comes after it
    // is another server state, not the same read twice (resolving and reopening an error, two
    // bulk statuses, two saves in a row).
    if (
      req.method() !== 'GET' &&
      ['fetch', 'xhr'].includes(req.resourceType())
    ) {
      recentGets.clear()
      return
    }
    if (
      req.method() !== 'GET' ||
      !['fetch', 'xhr'].includes(req.resourceType())
    )
      return
    const key = req.url()
    const now = Date.now()
    const prev = recentGets.get(key)
    if (prev && now - prev.at < 1000) {
      prev.count += 1
      if (prev.count === 2) push('dup-request', { url: key, count: prev.count })
    } else {
      recentGets.set(key, { at: now, count: 1 })
    }
  })

  page.on('response', async (res) => {
    if (res.status() < 400) return
    const req = res.request()
    // A GET that came back with an error is not a delivered read: the "Tentar novamente" (or the refetch
    // of whoever shows the error screen) right after fetches again on purpose. Without this, the
    // click less than 1 s after the last React Query automatic retry counted as a
    // double GET (MOD-02a, MOD-03a, MOD-04, ERR-02).
    if (req.method() === 'GET') recentGets.delete(req.url())
    push('http', {
      method: req.method(),
      url: res.url(),
      status: res.status(),
      ...(await readEnvelope(res)),
    })
  })

  await page.exposeFunction(
    '__e2eReport',
    (payload: Record<string, unknown>) => {
      if (payload.kind === 'toast' && payload.type === 'error') {
        push('toast-error', { text: payload.text, url: payload.url })
      }
      if (payload.kind === 'screen') {
        push('error-screen', {
          pattern: payload.pattern,
          text: payload.text,
          url: payload.url,
        })
      }
    },
  )
  await page.addInitScript(OBSERVER_SCRIPT)

  // Coverage recorder (docs/USER-FLOWS.md 0.12): visited route, opened dialog/sheet,
  // filled field, submitted form -> results/ui-coverage.jsonl.
  const record = (kind: string, name: string): void => {
    appendFileSync(
      'e2e/results/ui-coverage.jsonl',
      JSON.stringify({ kind, name, flow: flowId }) + '\n',
    )
  }
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame())
      record('rota', new URL(frame.url()).pathname)
  })
  await page.exposeFunction('__e2eCoverage', record)
  await page.addInitScript(() => {
    const send = (kind: string, name: unknown): void => {
      // `form.id` returns the <input name="id"> when the form has one: only text goes in.
      if (typeof name !== 'string') return
      const text = name.replace(/\s+/g, ' ').trim()
      // @ts-expect-error function exposed by Playwright
      if (text) window.__e2eCoverage(kind, text)
    }
    const SLOTS: Record<string, string> = {
      'dialog-title': 'dialog',
      'sheet-title': 'sheet',
      'alert-dialog-title': 'alert-dialog',
    }
    new MutationObserver(() => {
      for (const [slot, kind] of Object.entries(SLOTS))
        document
          .querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)
          .forEach((el) => {
            if (el.dataset.e2eSeen) return
            el.dataset.e2eSeen = '1'
            send(kind, el.textContent)
          })
    }).observe(document, { childList: true, subtree: true })
    const labelOf = (el: Element): string | null => {
      // `labels` exists on input, select, textarea, button...: read without pinning the class.
      const labels: unknown = Reflect.get(el, 'labels')
      let own: string | null | undefined
      if (labels instanceof NodeList) own = labels[0]?.textContent
      const label =
        own ??
        el
          .closest('[data-slot="field"]')
          ?.querySelector('[data-slot="field-label"], [data-slot="label"]')
          ?.textContent ??
        el.getAttribute('aria-label')
      return label ?? null
    }
    for (const type of ['input', 'change'])
      document.addEventListener(
        type,
        (e) => {
          if (e.target instanceof Element) send('campo', labelOf(e.target))
        },
        true,
      )
    document.addEventListener(
      'submit',
      (e) => {
        const form = e.target
        if (!(form instanceof Element)) return
        send(
          'formulario',
          form.getAttribute('data-testid') ?? form.getAttribute('id'),
        )
      },
      true,
    )
  })

  return {
    allow: (rule): void => {
      allowed.push(rule)
      for (const e of events) e.expected = e.expected || matches(e)
    },
    unexpected: () => events.filter((e) => !e.expected),
    all: () => events,
  }
}

// ---------- axe ----------
type A11yViolation = Awaited<
  ReturnType<AxeBuilder['analyze']>
>['violations'][number]

/** Runs axe on the page and appends every violation to `a11y.jsonl`. */
async function analyzeA11y(
  page: Page,
  testInfo: TestInfo,
  screen: string,
): Promise<Array<A11yViolation>> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  for (const v of result.violations) {
    appendFileSync(
      'e2e/results/a11y.jsonl',
      JSON.stringify({
        flowId: flowIdOf(testInfo.title),
        screen,
        url: page.url(),
        id: v.id,
        impact: v.impact,
        help: v.help,
        helpUrl: v.helpUrl,
        nodes: v.nodes
          .slice(0, 5)
          .map((n) => ({ target: n.target, summary: n.failureSummary })),
      }) + '\n',
    )
  }
  return result.violations
}

export async function scanA11y(
  page: Page,
  testInfo: TestInfo,
  screen: string,
): Promise<number> {
  // Never fails the test: goes to the report.
  return (await analyzeA11y(page, testInfo, screen)).length
}

/**
 * axe on a critical flow (`frontend.md` §11.2): every violation goes to the
 * report, and a serious or critical one fails the test
 * (_doc-lib/playwright.md#docs/accessibility-testing).
 */
export async function expectAccessible(
  page: Page,
  testInfo: TestInfo,
  screen: string,
): Promise<void> {
  const blocking = (await analyzeA11y(page, testInfo, screen))
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.help}`)
  expect.soft(blocking, `${screen}: axe serious/critical`).toEqual([])
}

/**
 * Annotates the report only when the measured finding shows up. A record, not an assertion: the
 * test goes on the same with or without the annotation.
 */
export function annotateWhen(
  condition: boolean,
  annotation: { type: string; description: string },
): void {
  if (condition) test.info().annotations.push(annotation)
}

// ---------- test estendido ----------
type Fixtures = {
  errors: ErrorCollector
  a11y: (screen: string) => Promise<number>
  /** axe that fails on serious/critical violations, for the critical flows. */
  axe: (screen: string) => Promise<void>
  /**
   * Teardown registered the moment the data exists, run after the test (pass or
   * fail) in reverse order. It replaces `finally { if (created) await drop() }`:
   * only what was created is registered, so the test body has no branch
   * (_doc-lib/playwright.md#docs/test-fixtures).
   */
  cleanup: (task: () => Promise<unknown>) => void
}

export const test = base.extend<Fixtures>({
  // `test.use({ storageState: statePath(...) })` resolves the path when the spec file is
  // loaded, not when the context is born; renewing here covers the gap (TASKS 20.44).
  storageState: async ({ storageState }, provide) => {
    if (typeof storageState === 'string') {
      const a = ACTORS.find((x) => x.key === FreshState.keyOf(storageState))
      if (a) FreshState.ensure(storageState, a)
    }
    await provide(storageState)
  },
  errors: [
    async ({ page }, provide, testInfo): Promise<void> => {
      const collector = await attachCollector(page, testInfo)
      await provide(collector)
      // Attaches the errors to the test result (shows in the HTML report and in the JSON).
      await testInfo.attach('errors.json', {
        body: JSON.stringify(collector.all(), null, 2),
        contentType: 'application/json',
      })
      // Policy: an unexpected error does NOT fail the test here (the flow may have passed);
      // it is already in errors.jsonl and becomes a finding in the summary. To fail the test,
      // the spec uses expect.soft(errors.unexpected()).toEqual([]) at the end.
    },
    { auto: true },
  ],
  a11y: async ({ page }, provide, testInfo) => {
    await provide((screen) => scanA11y(page, testInfo, screen))
  },
  axe: async ({ page }, provide, testInfo) => {
    await provide((screen) => expectAccessible(page, testInfo, screen))
  },
  cleanup: async ({}, provide) => {
    const tasks: Array<() => Promise<unknown>> = []
    await provide((task) => {
      tasks.push(task)
    })
    for (const task of tasks.reverse()) await task()
  },
})

export { expect }
