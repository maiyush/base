import { describe, expect, it } from 'vitest'

import { FIELD_FORMAT } from '#/lib/entity'

import {
  DECIMAL_INPUT_REGEX,
  blocksNumericKey,
  decimalToInput,
  formatDecimal,
  formatFileSize,
  normalizeDecimal,
} from './br-number'

describe('br-number', () => {
  it('accepts Brazilian decimal and the API one', () => {
    expect(DECIMAL_INPUT_REGEX.test('1.234,56')).toBe(true)
    expect(DECIMAL_INPUT_REGEX.test('31,50')).toBe(true)
    expect(DECIMAL_INPUT_REGEX.test('1234.56')).toBe(true)
    expect(DECIMAL_INPUT_REGEX.test('1.23,4')).toBe(false)
  })

  it('normalizes to the API format', () => {
    expect(normalizeDecimal('1.234,56')).toBe('1234.56')
    expect(normalizeDecimal('31,50')).toBe('31.50')
    expect(normalizeDecimal('1234.56')).toBe('1234.56')
  })

  it('shows with thousands and comma, keeping the decimal places', () => {
    expect(formatDecimal('1234.56')).toBe('1.234,56')
    expect(formatDecimal('42.00')).toBe('42,00')
    expect(formatDecimal('7')).toBe('7,00')
    expect(formatDecimal('10')).toBe('10,00')
    expect(formatDecimal('5.5')).toBe('5,50')
    expect(formatDecimal('31.50')).toBe('31,50')
    expect(formatDecimal('1234.5')).toBe('1.234,50')
    expect(formatDecimal('0.125')).toBe('0,125')
    expect(formatDecimal('abc')).toBe('abc')
    expect(decimalToInput('1234.56')).toBe('1234,56')
  })
})

const key = (
  value: string,
  modifiers: Partial<{ ctrlKey: boolean; metaKey: boolean }> = {},
): { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean } => ({
  key: value,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...modifiers,
})

describe('blocksNumericKey', () => {
  it('allows copy, paste and select all', () => {
    for (const letter of ['c', 'v', 'a', 'x', 'z']) {
      expect(
        blocksNumericKey(FIELD_FORMAT.INTEGER, key(letter, { ctrlKey: true })),
      ).toBe(false)
      expect(
        blocksNumericKey(FIELD_FORMAT.DECIMAL, key(letter, { metaKey: true })),
      ).toBe(false)
    }
  })

  it('blocks a loose letter and accepts digit and navigation', () => {
    expect(blocksNumericKey(FIELD_FORMAT.INTEGER, key('a'))).toBe(true)
    expect(blocksNumericKey(FIELD_FORMAT.INTEGER, key('7'))).toBe(false)
    expect(blocksNumericKey(FIELD_FORMAT.INTEGER, key('Home'))).toBe(false)
    expect(blocksNumericKey(FIELD_FORMAT.DECIMAL, key(','))).toBe(false)
    expect(blocksNumericKey(FIELD_FORMAT.INTEGER, key(','))).toBe(true)
  })

  it('non-numeric format blocks nothing', () => {
    expect(blocksNumericKey(null, key('a'))).toBe(false)
  })
})

describe('formatFileSize', () => {
  it('uses the pt-BR decimal comma and the largest unit that fits', () => {
    expect(formatFileSize(512)).toBe('512 bytes')
    expect(formatFileSize(2048)).toBe('2,0 KB')
    expect(formatFileSize(1572864)).toBe('1,5 MB')
    expect(formatFileSize(10485760)).toBe('10,0 MB')
    expect(formatFileSize(3 * 1024 ** 3)).toBe('3,0 GB')
  })
})
