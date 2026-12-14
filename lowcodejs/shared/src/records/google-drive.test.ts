import { describe, expect, it } from 'vitest'

import { GoogleDriveMappingDefaults } from './google-drive.js'

describe('GoogleDriveMappingDefaults', () => {
  it('gives a full empty mapping to a table that never saved one', () => {
    expect(GoogleDriveMappingDefaults.of(undefined)).toEqual(
      GoogleDriveMappingDefaults.EMPTY,
    )
    expect(GoogleDriveMappingDefaults.of(null)).toEqual(
      GoogleDriveMappingDefaults.EMPTY,
    )
  })

  it('fills only the keys a partial mapping lacks', () => {
    expect(GoogleDriveMappingDefaults.of({ name: 'f-titulo' })).toEqual({
      name: 'f-titulo',
      mimeType: null,
      owner: null,
      modifiedTime: null,
      link: null,
      thumbnail: null,
    })
  })

  it('returns a copy: changing it never changes the shared empty mapping', () => {
    const mapping = GoogleDriveMappingDefaults.of(undefined)
    mapping.name = 'f-titulo'

    expect(GoogleDriveMappingDefaults.EMPTY.name).toBeNull()
  })

  it('is mapped only when the title is', () => {
    expect(GoogleDriveMappingDefaults.isMapped(undefined)).toBe(false)
    expect(GoogleDriveMappingDefaults.isMapped({ link: 'f-link' })).toBe(false)
    expect(GoogleDriveMappingDefaults.isMapped({ name: 'f-titulo' })).toBe(true)
  })
})
