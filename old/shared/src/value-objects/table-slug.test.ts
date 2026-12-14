import { describe, expect, it } from 'vitest'

import { Slug } from './slug.js'
import { TableSlug } from './table-slug.js'

describe('Slug.error', () => {
  it('names the broken rule, or answers null', () => {
    expect(Slug.error('a')).toBe('O slug deve ter no mínimo 2 caracteres')
    expect(Slug.error('a'.repeat(81))).toBe(
      'O slug deve ter no máximo 80 caracteres',
    )
    expect(Slug.error('Clientes')).toBe(
      'Use apenas letras minúsculas, números e hífens, sem acentos ou caracteres especiais',
    )
    expect(Slug.error('clientes')).toBeNull()
  })
})

describe('TableSlug', () => {
  it('refuses a reserved slug only when asked to', () => {
    expect(TableSlug.error('paginated', { checkReserved: true })).toBe(
      TableSlug.RESERVED_MESSAGE,
    )
    expect(TableSlug.error('paginated', { checkReserved: false })).toBeNull()
  })

  it('the shape rule comes first', () => {
    expect(TableSlug.error('A', { checkReserved: true })).toBe(
      'O slug deve ter no mínimo 2 caracteres',
    )
    expect(TableSlug.error('clientes', { checkReserved: true })).toBeNull()
  })
})
