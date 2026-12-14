import type { Page } from '@playwright/test'

/** Socket.IO frames sent/received by the page (received ones prefixed with `<`). */
export function frames(page: Page): Array<string> {
  const out: Array<string> = []
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => {
      if (typeof f.payload === 'string') out.push(f.payload)
    })
    ws.on('framereceived', (f) => {
      if (typeof f.payload === 'string') out.push(`<${f.payload}`)
    })
  })
  // Before the upgrade Socket.IO talks over long-polling (default `io()` transports): the packets go in the
  // body of the `/socket.io/?EIO=` POST, separated by \x1e.
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/socket.io/?EIO='))
      out.push(...(r.postData() ?? '').split('\x1e'))
  })
  page.on('response', (r) => {
    if (r.request().method() === 'GET' && r.url().includes('/socket.io/?EIO='))
      void r
        .text()
        .then((t) => out.push(...t.split('\x1e').map((p) => `<${p}`)))
        .catch(() => null)
  })
  return out
}

/** Reopens the sidebar the previous step left collapsed, for the following flows. */
export async function reopenCollapsedSidebar(
  page: Page,
  state: string | null,
): Promise<void> {
  if (state === 'collapsed') await page.keyboard.press('Control+b')
}

/** Counts the `connect`s of the root namespace (chat) and of `/notifications` through the Socket.IO frames. */
export function trackSocketConnects(page: Page): {
  root: () => number
  notifications: () => number
  frames: Array<string>
} {
  const captured: Array<string> = []
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => {
      if (typeof f.payload === 'string') captured.push(f.payload)
    })
    ws.on('framereceived', (f) => {
      if (typeof f.payload === 'string') captured.push(`<${f.payload}`)
    })
  })
  // Before the upgrade Socket.IO talks over long-polling (default `io()` transports): the packets go in the
  // body of the `/socket.io/?EIO=` POST, separated by \x1e.
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/socket.io/?EIO='))
      captured.push(...(r.postData() ?? '').split('\x1e'))
  })
  page.on('response', (r) => {
    if (r.request().method() === 'GET' && r.url().includes('/socket.io/?EIO='))
      void r
        .text()
        .then((t) => captured.push(...t.split('\x1e').map((p) => `<${p}`)))
        .catch(() => null)
  })
  return {
    frames: captured,
    // Engine/Socket.IO CONNECT packet: `40` + (namespace + `,`)? + auth JSON.
    root: () => captured.filter((f) => /^40(\{|$)/.test(f)).length,
    notifications: () =>
      captured.filter((f) => f.startsWith('40/notifications')).length,
  }
}
