import { describe, expect, it } from 'vitest'

import { ImageDialogFormValidator } from '#/components/common/rich-editor/image-dialog-fields'
import { AdministratorMenuCreateValidator, isSafeHref } from '@lowcodejs/shared'

import { MENU_ITEM_TYPE } from './entity'
import { fieldsWithErrors } from './validator-test-helpers'

/**
 * The security side of the validators: what keeps an executable URL scheme
 * from entering the content.
 *
 * Separate from `validator.behavior.test.ts` on purpose: that one checks the
 * functional behavior of the forms, this one checks what an attacker
 * can stuff into an address field.
 */
describe('isSafeHref', () => {
  it('accepts the navigation schemes', () => {
    expect(isSafeHref('https://exemplo.test/x')).toBe(true)
    expect(isSafeHref('http://exemplo.test')).toBe(true)
    expect(isSafeHref('mailto:a@b.com')).toBe(true)
    expect(isSafeHref('tel:+5511999999999')).toBe(false)
  })

  it('accepts a relative address, which has no scheme', () => {
    expect(isSafeHref('/tables/x')).toBe(true)
    expect(isSafeHref('./x')).toBe(true)
    expect(isSafeHref('../x')).toBe(true)
    expect(isSafeHref('#ancora')).toBe(true)
    expect(isSafeHref('/x?a=b:c')).toBe(true)
  })

  // The premise "no scheme => relative => safe" was the hole: these five
  // have no scheme either, and all five are absolute. The browser inherits the
  // page scheme, and the backslash counts as a slash during resolution.
  it('rejects a protocol-relative address, which is absolute', () => {
    expect(isSafeHref('//evil.tld')).toBe(false)
    expect(isSafeHref('//evil.tld/roubo')).toBe(false)
    expect(isSafeHref('/\\evil.tld')).toBe(false)
    expect(isSafeHref('\\/evil.tld')).toBe(false)
    expect(isSafeHref('\\\\evil.tld')).toBe(false)
  })

  // The control character applies here too: the browser discards it before
  // resolving, so the double slash reassembles after cleanup.
  it('rejects protocol-relative disguised with a control character', () => {
    expect(isSafeHref('/\t/evil.tld')).toBe(false)
    expect(isSafeHref(' //evil.tld')).toBe(false)
  })

  it('rejects javascript:, including disguised', () => {
    expect(isSafeHref('javascript:alert(1)')).toBe(false)
    expect(isSafeHref('JavaScript:alert(1)')).toBe(false)
    expect(isSafeHref('  javascript:alert(1)')).toBe(false)
    expect(isSafeHref('java\tscript:alert(1)')).toBe(false)
    expect(isSafeHref('java\nscript:alert(1)')).toBe(false)
  })

  it('rejects data:, vbscript: and unknown schemes', () => {
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeHref('vbscript:msgbox(1)')).toBe(false)
    expect(isSafeHref('file:///etc/passwd')).toBe(false)
    expect(isSafeHref('qualquercoisa:x')).toBe(false)
  })
})

describe('ImageDialogFormValidator', () => {
  const image = {
    src: 'https://exemplo.test/foto.webp',
    alt: null,
    title: null,
    width: null,
    height: null,
    border: null,
    hspace: null,
    vspace: null,
    align: null,
    href: null,
    target: null,
    id: null,
    class: null,
  }

  it('accepts http links and relative links', () => {
    expect(
      fieldsWithErrors(ImageDialogFormValidator, {
        ...image,
        href: 'https://destino.test',
      }),
    ).toEqual([])
    expect(
      fieldsWithErrors(ImageDialogFormValidator, {
        ...image,
        href: '/tables/x',
      }),
    ).toEqual([])
  })

  it('rejects a link with the javascript: scheme', () => {
    expect(
      fieldsWithErrors(ImageDialogFormValidator, {
        ...image,
        href: 'javascript:alert(1)',
      }),
    ).toEqual(['href'])
  })
})

describe('AdministratorMenuCreateValidator', () => {
  const menu = {
    name: 'Externo',
    type: MENU_ITEM_TYPE.EXTERNAL,
    table: '',
    parent: '',
    html: '',
    url: 'https://destino.test',
    icon: null,
    isInitial: false,
    extension: null,
    order: 0,
  }

  it('accepts an external http url', () => {
    expect(fieldsWithErrors(AdministratorMenuCreateValidator, menu)).toEqual([])
  })

  it('rejects an external url with the javascript: scheme', () => {
    expect(
      fieldsWithErrors(AdministratorMenuCreateValidator, {
        ...menu,
        url: 'javascript:alert(1)',
      }),
    ).toEqual(['url'])
  })
})
