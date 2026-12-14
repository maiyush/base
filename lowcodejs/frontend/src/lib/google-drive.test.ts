import { describe, expect, it } from 'vitest'

import { GoogleDriveBrowser, GoogleDriveTable } from './google-drive'

const SETTING = {
  GOOGLE_DRIVE_ENABLED: true,
  GOOGLE_CLIENT_ID: ' 123-abc.apps.googleusercontent.com ',
  GOOGLE_API_KEY: 'AIza-key',
  GOOGLE_APP_ID: '123456789012',
}

describe('GoogleDriveBrowser.configOf', () => {
  it('returns the three trimmed keys when the integration is on', () => {
    expect(GoogleDriveBrowser.configOf(SETTING)).toEqual({
      clientId: '123-abc.apps.googleusercontent.com',
      apiKey: 'AIza-key',
      appId: '123456789012',
    })
  })

  it('is null when it is off, incomplete or the Setting did not load', () => {
    expect(
      GoogleDriveBrowser.configOf({ ...SETTING, GOOGLE_DRIVE_ENABLED: false }),
    ).toBeNull()
    expect(
      GoogleDriveBrowser.configOf({ ...SETTING, GOOGLE_API_KEY: '  ' }),
    ).toBeNull()
    expect(
      GoogleDriveBrowser.configOf({ ...SETTING, GOOGLE_APP_ID: null }),
    ).toBeNull()
    expect(GoogleDriveBrowser.configOf(undefined)).toBeNull()
  })
})

describe('GoogleDriveBrowser.pickedIds', () => {
  it('returns the ids of what was picked', () => {
    expect(
      GoogleDriveBrowser.pickedIds({
        action: 'picked',
        docs: [{ id: 'a1', name: 'x' }, { id: 'b2' }],
      }),
    ).toEqual(['a1', 'b2'])
  })

  it('is null for a cancel, an unknown answer and a malformed one', () => {
    expect(GoogleDriveBrowser.pickedIds({ action: 'cancel' })).toBeNull()
    expect(GoogleDriveBrowser.pickedIds({ action: 'loaded' })).toBeNull()
    expect(GoogleDriveBrowser.pickedIds('nope')).toBeNull()
    expect(GoogleDriveBrowser.pickedIds(null)).toBeNull()
  })
})

describe('GoogleDriveTable', () => {
  it('reads a table saved before the integration as unmapped, without crashing', () => {
    expect(GoogleDriveTable.isMapped({ googleDriveFields: undefined })).toBe(
      false,
    )
    expect(GoogleDriveTable.isMapped({})).toBe(false)
    expect(GoogleDriveTable.isMapped(undefined)).toBe(false)
    expect(GoogleDriveTable.mappingOf({})).toEqual({
      name: null,
      mimeType: null,
      owner: null,
      modifiedTime: null,
      link: null,
      thumbnail: null,
    })
  })

  it('is mapped once the title is', () => {
    const table = {
      googleDriveFields: {
        name: 'f-titulo',
        mimeType: null,
        owner: null,
        modifiedTime: null,
        link: null,
        thumbnail: null,
      },
    }

    expect(GoogleDriveTable.isMapped(table)).toBe(true)
    expect(GoogleDriveTable.mappingOf(table).name).toBe('f-titulo')
  })
})
