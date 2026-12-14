// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { EmbedCode } from './embed-code'

describe('EmbedCode.iframe', () => {
  it('keeps the snippet of an ordinary table unchanged', () => {
    expect(
      EmbedCode.iframe('https://app.example/tables/clientes', 'Clientes'),
    ).toBe(
      '<iframe src="https://app.example/tables/clientes" title="Clientes" width="100%" height="600" frameborder="0"></iframe>',
    )
  })

  it('does not let a quote in the table name add an attribute', () => {
    const snippet = EmbedCode.iframe(
      'https://app.example/tables/x',
      'x" onload="alert(document.domain)',
    )
    const template = document.createElement('template')
    template.innerHTML = snippet
    const iframe = template.content.querySelector('iframe')

    expect(iframe?.getAttributeNames()).toEqual([
      'src',
      'title',
      'width',
      'height',
      'frameborder',
    ])
    expect(iframe?.getAttribute('title')).toBe(
      'x" onload="alert(document.domain)',
    )
  })

  it('escapes the markup characters of the name', () => {
    expect(EmbedCode.iframe('/t', '<b>&"')).toContain(
      'title="&lt;b&gt;&amp;&quot;"',
    )
  })
})
