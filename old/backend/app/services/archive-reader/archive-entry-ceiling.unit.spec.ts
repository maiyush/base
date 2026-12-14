import { ROW_FILE_BATCH_MAX_FILES } from '@lowcodejs/shared'
import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ArchiveReaderService from '#services/archive-reader/archive-reader.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The entry ceiling was checked after `JSZip.loadAsync`, which builds one
 * object per central-directory record: a small zip of empty entries made
 * the index (and the memory) before the ceiling said no (F4-17). The count
 * now comes off the raw bytes first.
 */
const reader = fromContainer<ArchiveReaderService>(ArchiveReaderService)

async function zipWith(count: number, prefix = ''): Promise<Buffer> {
  const zip = new JSZip()
  for (let index = 0; index < count; index++)
    zip.file(`${prefix}arquivo-${index}.txt`, '')
  return zip.generateAsync({ type: 'nodebuffer' })
}

describe('archive reader > entry ceiling before the index', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('refuses an archive far past the ceiling without loading it', async () => {
    const buffer = await zipWith(ROW_FILE_BATCH_MAX_FILES * 4 + 1)
    const load = vi.spyOn(JSZip, 'loadAsync')

    const opened = await reader().open(buffer)

    expect(opened.isLeft()).toBe(true)
    expect(opened.value).toMatchObject({ code: 'ARCHIVE_TOO_MANY_FILES' })
    expect(load).not.toHaveBeenCalled()
  })

  // Finder litter (`__MACOSX/`) does not count toward the ceiling: an archive
  // a little over it in raw records still opens and is judged by its files.
  it('still opens a macOS archive whose litter doubles the records', async () => {
    const zip = new JSZip()
    for (let index = 0; index < ROW_FILE_BATCH_MAX_FILES; index++) {
      zip.file(`arquivo-${index}.txt`, '')
      zip.file(`__MACOSX/._arquivo-${index}.txt`, '')
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer' })

    const opened = await reader().open(buffer)

    expect(opened.isRight()).toBe(true)
  })

  it('keeps the exact ceiling on the useful files', async () => {
    const opened = await reader().open(
      await zipWith(ROW_FILE_BATCH_MAX_FILES + 1),
    )

    expect(opened.value).toMatchObject({
      code: 'ARCHIVE_TOO_MANY_FILES',
      count: ROW_FILE_BATCH_MAX_FILES + 1,
    })
  })
})
