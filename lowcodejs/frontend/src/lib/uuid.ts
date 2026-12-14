import { canRandomUUID } from './browser-support'

/**
 * A UUID v4 that also works outside a secure context.
 *
 * `crypto.randomUUID` only exists on https and localhost: on an installation opened
 * over plain http (internal network, IP) it is `undefined`, and adding a dropdown
 * option, creating a kanban column or a form rule threw
 * `TypeError`. `crypto.getRandomValues` has no such restriction, and with it
 * the same format is built (RFC 4122, section 4.4).
 */
export function uuid(): string {
  if (canRandomUUID()) {
    return globalThis.crypto.randomUUID()
  }

  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  // Version 4 and RFC 4122 variant.
  // The array has 16 bytes, so the `?? 0` never kicks in; and `undefined & n` already
  // gave 0 in JS.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'))
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-')
}
