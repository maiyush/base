// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { FileImportTruncatedNotice } from './file-import-step-name'

describe('FileImportTruncatedNotice', () => {
  afterEach(cleanup)

  it('warns that the file was cut at the row ceiling', () => {
    render(
      <FileImportTruncatedNotice
        upload={{ truncated: true, totalRows: 50000 }}
      />,
    )

    const notice = screen.getByTestId('file-import-truncated')
    expect(notice.textContent).toContain('50000')
  })

  it('says nothing when the whole file was read', () => {
    render(
      <FileImportTruncatedNotice
        upload={{ truncated: false, totalRows: 120 }}
      />,
    )

    expect(screen.queryByTestId('file-import-truncated')).toBeNull()
  })
})
