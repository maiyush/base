import { describe, expect, it } from 'vitest'

import {
  breadcrumbJsonLd,
  buildRouteHead,
  canonicalUrl,
  localizedHeadLinks,
  openGraphLocale,
  preconnectLinks,
  robotsMeta,
} from './page-head'

const root = { loaderData: { systemName: 'Plataforma' } }

describe('buildRouteHead', () => {
  it('uses the route title with the system name', () => {
    const head = buildRouteHead(
      { matches: [root, { status: 'success' }] },
      { title: 'Clientes' },
    )
    expect(head.meta[0]).toEqual({ title: 'Clientes - Plataforma' })
  })

  it('a route that threw notFound becomes "Página não encontrada"', () => {
    const head = buildRouteHead(
      { matches: [root, { status: 'notFound' }] },
      { title: 'Tabela' },
    )
    expect(head.meta[0]).toEqual({
      title: 'Página não encontrada - Plataforma',
    })
  })

  it('the root drawing the 404 also counts', () => {
    const head = buildRouteHead(
      { matches: [{ ...root, _notFound: true }] },
      { title: 'Tabela' },
    )
    expect(head.meta[0]).toEqual({
      title: 'Página não encontrada - Plataforma',
    })
  })
})

describe('preconnectLinks', () => {
  it('opens the API origin ahead of time', () => {
    expect(
      preconnectLinks('https://api.example.com/v1', 'https://app.example.com'),
    ).toEqual([{ rel: 'preconnect', href: 'https://api.example.com' }])
  })

  it('skips the page origin and a malformed address', () => {
    expect(
      preconnectLinks('https://app.example.com/api', 'https://app.example.com'),
    ).toEqual([])
    expect(preconnectLinks('', 'https://app.example.com')).toEqual([])
  })
})

describe('canonicalUrl', () => {
  it('is the absolute path without filters, keeping page and _id', () => {
    expect(
      canonicalUrl('https://app.example.com/', {
        pathname: '/tables/tasks/row/',
        search: { _id: 'r1', search: 'x', 'order-name': 'asc' },
      }),
    ).toBe('https://app.example.com/tables/tasks/row?_id=r1')
    expect(
      canonicalUrl('https://app.example.com', {
        pathname: '/users',
        search: { page: 2 },
      }),
    ).toBe('https://app.example.com/users?page=2')
    expect(
      canonicalUrl('https://app.example.com', {
        pathname: '/users',
        search: { page: 1 },
      }),
    ).toBe('https://app.example.com/users')
  })

  it('has nothing without the site address', () => {
    expect(canonicalUrl('', { pathname: '/users' })).toBeUndefined()
  })
})

describe('localizedHeadLinks', () => {
  const canonical = 'https://app.example.com/users?page=2'

  it('keeps the pt-BR canonical unprefixed, exactly as before', () => {
    expect(localizedHeadLinks(canonical, 'pt-BR')[0]).toEqual({
      rel: 'canonical',
      href: canonical,
    })
  })

  it('lists the reciprocal hreflang of every locale plus x-default', () => {
    expect(localizedHeadLinks(canonical, 'es')).toEqual([
      { rel: 'canonical', href: 'https://app.example.com/es/users?page=2' },
      { rel: 'alternate', hrefLang: 'pt-BR', href: canonical },
      {
        rel: 'alternate',
        hrefLang: 'es',
        href: 'https://app.example.com/es/users?page=2',
      },
      {
        rel: 'alternate',
        hrefLang: 'en',
        href: 'https://app.example.com/en/users?page=2',
      },
      { rel: 'alternate', hrefLang: 'x-default', href: canonical },
    ])
  })

  it('has nothing without a canonical', () => {
    expect(localizedHeadLinks(undefined, 'pt-BR')).toEqual([])
  })
})

describe('openGraphLocale', () => {
  it('maps each locale to the Open Graph form, pt_BR by default', () => {
    expect(openGraphLocale()).toBe('pt_BR')
    expect(openGraphLocale('es')).toBe('es_ES')
    expect(openGraphLocale('en')).toBe('en_US')
  })
})

describe('robotsMeta', () => {
  const noindex = [{ name: 'robots', content: 'noindex, nofollow' }]

  it('closes the forms, setup and not found', () => {
    expect(robotsMeta(['__root__', '/_authentication'], false, true)).toEqual(
      noindex,
    )
    expect(robotsMeta(['/setup/admin/'], false, true)).toEqual(noindex)
    expect(robotsMeta(['__root__'], true, true)).toEqual(noindex)
  })

  it('keeps the sign-in at / indexable, as the home page of the installation', () => {
    const signIn = [
      '__root__',
      '/_authentication',
      '/_authentication/_sign-in/',
    ]
    expect(robotsMeta(signIn, false, true)).toEqual([])
    expect(robotsMeta(signIn, false, false)).toEqual(noindex)
  })

  it('keeps the other pages indexable in production only', () => {
    const tablePage = ['__root__', '/_private/tables/$slug/']
    expect(robotsMeta(tablePage, false, true)).toEqual([])
    expect(robotsMeta(tablePage, false, false)).toEqual(noindex)
  })
})

describe('breadcrumbJsonLd', () => {
  it('numbers the items and escapes <', () => {
    const script = breadcrumbJsonLd([
      { name: 'Tasks', url: 'https://a.com/tables/tasks' },
      { name: '</script>', url: 'https://a.com/tables/tasks/row?_id=1' },
    ])
    expect(script.type).toBe('application/ld+json')
    expect(script.children).not.toContain('</script>')
    expect(JSON.parse(script.children)).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [{ position: 1, name: 'Tasks' }, { position: 2 }],
    })
  })
})
