import { describe, expect, it } from 'vitest'

import {
  isStorageAddress,
  AdministratorMenuCreateValidator,
  AdministratorMenuUpdateValidator,
} from './menus.validator.js'
import { isSafeHref } from '../../validator.js'

const OID = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('menus validators', () => {
  it('create puts the item at the root when parent is missing', () => {
    expect(
      AdministratorMenuCreateValidator.parse({
        name: 'M',
        type: 'SEPARATOR',
      }),
    ).toEqual({ name: 'M', type: 'SEPARATOR', parent: null })
  })

  it('create requires the URL of an EXTERNAL item and refuses javascript:', () => {
    expect(() =>
      AdministratorMenuCreateValidator.parse({
        name: 'M',
        type: 'EXTERNAL',
      }),
    ).toThrow()
    expect(() =>
      AdministratorMenuCreateValidator.parse({
        name: 'M',
        type: 'EXTERNAL',
        url: 'javascript:alert(1)',
      }),
    ).toThrow()
  })

  it('update leaves parent untouched when it is missing', () => {
    expect(
      AdministratorMenuUpdateValidator.parse({
        params: { _id: OID },
        body: { name: 'N' },
      }),
    ).toEqual({ params: { _id: OID }, body: { name: 'N' } })
  })

  it('update requires the html of a PAGE and the url of an EXTERNAL item', () => {
    for (const body of [{ type: 'PAGE' }, { type: 'EXTERNAL' }]) {
      expect(() =>
        AdministratorMenuUpdateValidator.parse({ params: { _id: OID }, body }),
      ).toThrow()
    }
    expect(() =>
      AdministratorMenuUpdateValidator.parse({
        params: { _id: OID },
        body: { type: 'PAGE', html: '<p/>' },
      }),
    ).not.toThrow()
  })

  it('isSafeHref refuses protocol-relative and control-character tricks', () => {
    expect(isSafeHref('/pagina')).toBe(true)
    expect(isSafeHref('mailto:a@b.com')).toBe(true)
    expect(isSafeHref('//evil.tld')).toBe(false)
    expect(isSafeHref('java\tscript:alert(1)')).toBe(false)
  })

  it('icon accepts only an address of the storage', () => {
    expect(
      AdministratorMenuCreateValidator.parse({
        name: 'M',
        type: 'SEPARATOR',
        icon: 'https://api.exemplo.org/storage/a1b2c3.webp?expires=1&signature=f',
      }),
    ).toMatchObject({
      icon: 'https://api.exemplo.org/storage/a1b2c3.webp?expires=1&signature=f',
    })
    expect(() =>
      AdministratorMenuCreateValidator.parse({
        name: 'M',
        type: 'SEPARATOR',
        icon: 'https://rastreio.example/pixel.gif',
      }),
    ).toThrow()
    expect(() =>
      AdministratorMenuUpdateValidator.parse({
        params: { _id: OID },
        body: { icon: 'javascript:alert(1)' },
      }),
    ).toThrow()
  })

  it('isStorageAddress reads the /storage/<key> path of an http(s) URL', () => {
    expect(isStorageAddress('http://localhost:3000/storage/ws/abc.png')).toBe(
      true,
    )
    expect(isStorageAddress('/storage/abc.png')).toBe(false)
    expect(isStorageAddress('https://h.tld/storage/a/b/c.png')).toBe(false)
    expect(isStorageAddress('https://u:p@h.tld/storage/abc.png')).toBe(false)
    expect(isStorageAddress('data:image/png;base64,AAAA')).toBe(false)
    expect(isStorageAddress('https://h.tld/files/abc.png')).toBe(false)
  })
})
