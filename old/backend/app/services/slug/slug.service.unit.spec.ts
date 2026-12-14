import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, describe, expect, it } from 'vitest'

import { DateContract } from '#services/date/date.contract'
import SlugService from '#services/slug/slug.service'
import { provide, useContainer } from '#tests/di-fixtures'

describe('SlugService.unique', () => {
  beforeAll(async () => {
    await useContainer()
  })

  it('falls back to a suffix taken from the injected clock when every numbered slug is used', () => {
    const slugs = configureServiceTest({
      service: SlugService,
      mocks: [
        provide(DateContract, {
          now: (): Date => new Date(1_700_000_001_234),
        }),
      ],
    })
    const taken = [
      'nome',
      ...Array.from({ length: 998 }, (_, index) => `nome-${index + 2}`),
    ]

    expect(slugs.unique('Nome', taken)).toBe('nome-1234')
  })
})

describe('SlugService.sourceText', () => {
  beforeAll(async () => {
    await useContainer()
  })

  it('reads the field that names the row as `String()` read it, without `[object Object]`', () => {
    const slugs = configureServiceTest({
      service: SlugService,
      mocks: [provide(DateContract, { now: (): Date => new Date(0) })],
    })

    expect(slugs.sourceText('Pedido 1')).toBe('Pedido 1')
    expect(slugs.sourceText(42)).toBe('42')
    expect(slugs.sourceText(['a', 'b'])).toBe('a,b')
    expect(slugs.sourceText({ _id: 'abc' })).toBe('abc')
    expect(slugs.sourceText({ label: 'x' })).toBe('')
  })
})

describe('SlugService > shareable slug of the rows', () => {
  beforeAll(async () => {
    await useContainer()
  })

  function slugs(): SlugService {
    return configureServiceTest({
      service: SlugService,
      mocks: [provide(DateContract, { now: (): Date => new Date(0) })],
    })
  }

  it('fills only the rows with text, unique against the used ones and among themselves', () => {
    expect(
      slugs().fillRowSlugs(
        [
          { id: 'a', value: 'Pedido' },
          { id: 'b', value: 'Pedido' },
          { id: 'c', value: { _id: 'x' } },
          { id: 'd', value: 7 },
        ],
        ['pedido'],
      ),
    ).toEqual([
      { id: 'a', slug: 'pedido-2' },
      { id: 'b', slug: 'pedido-3' },
      { id: 'd', slug: '7' },
    ])
  })

  it('redoes all: empty text clears and a collision gets a suffix', () => {
    expect(
      slugs().regenerateRowSlugs([
        { id: 'a', value: 'Pedido' },
        { id: 'b', value: '  ' },
        { id: 'c', value: 'Pedido' },
      ]),
    ).toEqual([
      { id: 'a', slug: 'pedido' },
      { id: 'b', slug: null },
      { id: 'c', slug: 'pedido-2' },
    ])
  })
})
