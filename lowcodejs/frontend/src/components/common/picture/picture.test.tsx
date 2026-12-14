import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Picture } from './picture'

describe('Picture', () => {
  it('fetches the LCP image first and never lazily', () => {
    const html = renderToStaticMarkup(
      <Picture
        src="/hero.png"
        alt="Capa"
        width={1600}
        height={1200}
        position="lcp"
      />,
    )
    expect(html).toContain('loading="eager"')
    expect(html.toLowerCase()).toContain('fetchpriority="high"')
    expect(html).toContain('width="1600"')
    expect(html).toContain('alt="Capa"')
  })

  it('defers an image below the fold', () => {
    const html = renderToStaticMarkup(
      <Picture
        src="/file.png"
        alt="Anexo"
        width={256}
        height={128}
        position="fold"
      />,
    )
    expect(html).toContain('loading="lazy"')
  })
})
