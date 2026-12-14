import { fromPartial } from '@total-typescript/shoehorn'
import { describe, expect, it } from 'vitest'

import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import {
  fileKind,
  isInsideFolder,
  isSearchingFiles,
  openFolderOf,
  rowFolderIds,
  spanAllFolders,
} from './files-layout'

const TREE = [
  {
    id: 'a',
    label: 'Artigos',
    children: [
      {
        id: 'a1',
        label: 'Metadados',
        children: [{ id: 'a11', label: 'Dublin Core', children: [] }],
      },
    ],
  },
  { id: 'l', label: 'Livros', children: [] },
]

describe('files-layout', () => {
  it('classifies the file by mimetype', () => {
    expect(fileKind('application/pdf')).toBe('pdf')
    expect(fileKind('image/png')).toBe('image')
    expect(
      fileKind(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe('doc')
    expect(fileKind('application/zip')).toBe('archive')
    expect(fileKind(null)).toBe('other')
  })

  it('tells when a folder would go inside itself', () => {
    expect(isInsideFolder(TREE, 'a', 'a11')).toBe(true)
    expect(isInsideFolder(TREE, 'a', 'a')).toBe(true)
    expect(isInsideFolder(TREE, 'a1', 'l')).toBe(false)
  })

  it('reads the folders of an item as a list', () => {
    const field = fromPartial<WorkspaceFieldShowResponse>({ slug: 'pastas' })
    expect(
      rowFolderIds(
        fromPartial<WorkspaceRowShowResponse>({ pastas: ['a', 'l'] }),
        field,
      ),
    ).toEqual(['a', 'l'])
    expect(
      rowFolderIds(
        fromPartial<WorkspaceRowShowResponse>({ pastas: 'a' }),
        field,
      ),
    ).toEqual(['a'])
    expect(
      rowFolderIds(
        fromPartial<WorkspaceRowShowResponse>({ pastas: null }),
        field,
      ),
    ).toEqual([])
  })

  describe('search spanning every folder', () => {
    const table = fromPartial<WorkspaceTableShowResponse>({
      layoutFields: {},
      fields: [
        fromPartial<WorkspaceFieldShowResponse>({
          _id: 'f1',
          slug: 'pastas',
          type: 'CATEGORY',
          category: TREE,
        }),
      ],
    })
    const folderOnly = { pastas: 'a', 'pastas-subfolders': 'include' }
    const withSearch = { ...folderOnly, search: 'trabalho' }

    it('keeps the folder when nothing else filters', () => {
      expect(isSearchingFiles(table, folderOnly)).toBe(false)
      expect(spanAllFolders(table, folderOnly, folderOnly)).toEqual(folderOnly)
      expect(openFolderOf(table, folderOnly)?.id).toBe('a')
    })

    it('drops the folder while a search or a filter is on', () => {
      expect(isSearchingFiles(table, withSearch)).toBe(true)
      expect(spanAllFolders(table, withSearch, withSearch)).toEqual({
        search: 'trabalho',
      })
      expect(openFolderOf(table, withSearch)).toBeNull()
    })
  })
})
