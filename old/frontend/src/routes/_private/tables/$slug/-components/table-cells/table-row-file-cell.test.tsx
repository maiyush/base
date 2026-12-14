import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import { makeField, makeRow, makeStorage } from '#/lib/test-factories'

import { TableRowFileCell } from './table-row-file-cell'

/**
 * F9-02 (defense in depth): the attachment link used the raw `value.url`. On the
 * normal path the `url` comes from the server (`APP_SERVER_URL` + filename), but
 * an object saved on the row that does not go through the populate would arrive here with an
 * arbitrary scheme. The link only gets a safe-scheme destination.
 */
describe('TableRowFileCell', () => {
  const field = makeField({ slug: 'anexo', type: FIELD_TYPE.FILE })

  // React 19 already neutralizes `javascript:` in `href`; `data:` it lets
  // through, and it is what opens arbitrary HTML in the new tab.
  it('does not put an unsafe scheme in the attachment href', () => {
    const row = makeRow({
      anexo: [
        makeStorage({
          _id: 'forjado',
          url: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
          originalName: 'nota.pdf',
          mimetype: 'application/pdf',
        }),
      ],
    })

    const html = renderToStaticMarkup(
      <TableRowFileCell
        row={row}
        field={field}
      />,
    )

    expect(html).toContain('nota.pdf')
    expect(html).not.toContain('data:text/html')
  })

  it('keeps the attachment link served by the API', () => {
    const row = makeRow({
      anexo: [
        makeStorage({
          _id: 'real',
          url: 'https://api.exemplo.com/storage/nota.pdf',
          originalName: 'nota.pdf',
          mimetype: 'application/pdf',
        }),
      ],
    })

    const html = renderToStaticMarkup(
      <TableRowFileCell
        row={row}
        field={field}
      />,
    )

    expect(html).toContain('href="https://api.exemplo.com/storage/nota.pdf"')
  })
})
