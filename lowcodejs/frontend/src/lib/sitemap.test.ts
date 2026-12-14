import { describe, expect, it } from 'vitest'

import { SITEMAP_ENTRIES, buildRobotsTxt, buildSitemapXml } from './sitemap'

describe('buildSitemapXml', () => {
  it('writes absolute locations and lastmod only when known', () => {
    const xml = buildSitemapXml('https://app.example.com/', [
      { path: '/' },
      { path: '/x', lastmod: '2026-10-01' },
    ])
    expect(xml).toContain('<loc>https://app.example.com/</loc>')
    expect(xml).toContain('<loc>https://app.example.com/x</loc>')
    expect(xml.match(/<lastmod>/g)).toHaveLength(1)
    expect(xml).toContain('<lastmod>2026-10-01</lastmod>')
  })

  it('escapes the location', () => {
    expect(buildSitemapXml('https://a.com', [{ path: '/?a=1&b=2' }])).toContain(
      '/?a=1&amp;b=2',
    )
  })

  it('lists the home page and not the noindex sign-up form', () => {
    const paths = SITEMAP_ENTRIES.map((entry) => entry.path)
    expect(paths).toEqual(['/'])
  })
})

describe('buildRobotsTxt', () => {
  it('closes the private prefixes and points to the sitemap in production', () => {
    const robots = buildRobotsTxt({
      appUrl: 'https://app.example.com',
      production: true,
      privatePrefixes: ['/users/'],
    })
    expect(robots).toContain('Allow: /\nDisallow: /users/')
    expect(robots).toContain('Sitemap: https://app.example.com/sitemap.xml')
  })

  it('disallows everything outside production', () => {
    expect(
      buildRobotsTxt({
        appUrl: 'http://localhost:5173',
        production: false,
        privatePrefixes: ['/users/'],
      }),
    ).toBe('User-agent: *\nDisallow: /\n')
  })
})
