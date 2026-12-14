import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SubmitButton } from './submit-button'

describe('SubmitButton', () => {
  it('submits the form and stays enabled while idle', () => {
    const html = renderToStaticMarkup(
      <SubmitButton pending={false}>Salvar</SubmitButton>,
    )
    expect(html).toContain('type="submit"')
    expect(html).not.toContain(' disabled=""')
    expect(html).not.toContain('data-slot="spinner"')
  })

  it('locks and shows the spinner while the submit is in flight', () => {
    const html = renderToStaticMarkup(
      <SubmitButton pending>Salvar</SubmitButton>,
    )
    expect(html).toContain(' disabled=""')
    expect(html).toContain('data-slot="spinner"')
  })

  it('stays locked by its own disabled rule when idle', () => {
    const html = renderToStaticMarkup(
      <SubmitButton
        pending={false}
        disabled
      >
        Salvar
      </SubmitButton>,
    )
    expect(html).toContain(' disabled=""')
  })
})
