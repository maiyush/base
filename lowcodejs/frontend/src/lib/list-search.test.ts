import { describe, expect, it } from 'vitest'

import {
  choice,
  dynamicFilters,
  search,
  text,
  withExtra,
  withSingleOrder,
} from './list-search'

describe('withExtra', () => {
  it('reads the keys declared as text', () => {
    const validate = withExtra(['name'] as const)
    expect(validate({ name: 'Clientes', other: 'x' }).name).toBe('Clientes')
  })

  it('returns undefined for what it rejected, to win the merge with the raw value', () => {
    const validate = withExtra([] as const)
    const output = validate({
      $where: '1',
      'order-name': 'sideways',
      page: '2',
    })
    expect(output.page).toBe(2)
    expect('$where' in output && output.$where).toBe(undefined)
    expect('order-name' in output && output['order-name']).toBe(undefined)
  })
})

describe('text and choice', () => {
  it('accept the number and boolean the router decode produces', () => {
    expect(text(404)).toBe('404')
    expect(text(true)).toBe('true')
    expect(choice(true, ['true'] as const)).toBe('true')
    expect(text(null)).toBe(undefined)
    expect(choice({}, ['true'] as const)).toBe(undefined)
  })
})

describe('dynamicFilters', () => {
  it('keeps the filter key built at runtime', () => {
    expect(
      dynamicFilters({
        tipo: 'f6988d83-4ece-40d5-9b99-7d3e7b46c1e6',
        'data-de-inicio-initial': '2026-08-01',
      }),
    ).toEqual({
      tipo: 'f6988d83-4ece-40d5-9b99-7d3e7b46c1e6',
      'data-de-inicio-initial': '2026-08-01',
    })
  })

  it('leaves the known ones to each one checker', () => {
    expect(
      dynamicFilters({
        page: '2',
        perPage: '20',
        trashed: 'true',
        'order-titulo': 'asc',
      }),
    ).toEqual({})
  })

  it('drops the cleared filter, so it leaves the URL', () => {
    expect(dynamicFilters({ tipo: '', prioridade: '   ' })).toEqual({})
  })

  it('rejects a key that does not have a field slug shape', () => {
    expect(
      dynamicFilters({
        // Computed key on purpose: `__proto__: 'x'` in a literal does not create an
        // own property, and the test would pass without exercising anything.
        ['__proto__']: 'x',
        $where: 'x',
        'permissions.list.kind': 'PUBLIC',
        Tipo: 'x',
        'tipo!': 'x',
      }),
    ).toEqual({})
  })

  it('accepts the date field range suffix', () => {
    expect(
      dynamicFilters({
        'data-de-inicio-initial': '2026-08-01',
        'data-de-inicio-final': '2026-08-31',
      }),
    ).toEqual({
      'data-de-inicio-initial': '2026-08-01',
      'data-de-inicio-final': '2026-08-31',
    })
  })

  it('keeps the "Vazio" marker of text and list and the -empty date key', () => {
    expect(
      dynamicFilters({
        nome: '__empty__',
        tipo: 'a,__empty__',
        'data-de-inicio-empty': 1,
      }),
    ).toEqual({
      nome: '__empty__',
      tipo: 'a,__empty__',
      'data-de-inicio-empty': '1',
    })
  })

  it('ignores what is neither text nor number', () => {
    expect(dynamicFilters({ tipo: true, prioridade: null })).toEqual({})
  })

  it('returns as text the number the router converted', () => {
    expect(dynamicFilters({ inteiro: 6 })).toEqual({ inteiro: '6' })
  })

  it('treats the `search` slug as a field filter', () => {
    expect(dynamicFilters({ search: 'achar' })).toEqual({ search: 'achar' })
  })
})

describe('withSingleOrder', () => {
  it('replaces the previous order with the new one and goes back to page 1', () => {
    expect(
      withSingleOrder(
        { 'order-nome': 'asc', search: 'x', page: 3 },
        'order-preco',
        'desc',
      ),
    ).toEqual({ search: 'x', 'order-preco': 'desc', page: 1 })
  })

  it('the same column only flips the direction', () => {
    expect(
      withSingleOrder({ 'order-nome': 'asc' }, 'order-nome', 'desc'),
    ).toEqual({ 'order-nome': 'desc', page: 1 })
  })
})

describe('search', () => {
  // ERRLOG-01: "Em aberto" sends `resolved: false`, and dropping it made the API list
  // everything, so an error marked as resolved stayed in the open list.
  it('keeps an explicit false, like a zero', () => {
    expect(search({ resolved: false, min: 0 })).toBe('?resolved=false&min=0')
  })

  it('drops what was not filled in', () => {
    expect(search({ a: undefined, b: null, c: '' })).toBe('')
  })
})
