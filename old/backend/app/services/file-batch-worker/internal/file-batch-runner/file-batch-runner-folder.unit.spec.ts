import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'

import FileBatchRunnerService from './file-batch-runner.service'

/** The open folder of the Documents layout, as the batch rows get it. */
const FOLDERS = FieldFactory.makeField({
  _id: 'folders',
  slug: 'pastas',
  type: FIELD_TYPE.CATEGORY,
  category: [
    {
      id: 'artigos',
      label: 'Artigos',
      children: [{ id: 'web', label: 'Web', children: [] }],
    },
  ],
})

describe('file-batch-runner > folder', () => {
  it('the row keeps only the nodes still in the tree', () => {
    expect(
      FileBatchRunnerService.rowFolder([FOLDERS], {
        categoryFieldId: 'folders',
        categoryIds: ['web', 'apagada'],
      }),
    ).toEqual({ slug: 'pastas', ids: ['web'] })
  })

  it('no folder when every node is gone, or the field is', () => {
    expect(
      FileBatchRunnerService.rowFolder([FOLDERS], {
        categoryFieldId: 'folders',
        categoryIds: ['apagada'],
      }),
    ).toBeNull()
    expect(
      FileBatchRunnerService.rowFolder([], {
        categoryFieldId: 'folders',
        categoryIds: ['web'],
      }),
    ).toBeNull()
  })
})
