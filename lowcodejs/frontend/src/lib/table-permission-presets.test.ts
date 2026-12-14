import { describe, expect, it } from 'vitest'

import { TABLE_PERMISSION_ACTIONS } from './constant'
import { TABLE_PERMISSION } from './entity'
import { groupBinding, nobodyBinding, publicBinding } from './permission'
import {
  COLLABORATION_PRESET,
  COLLABORATION_PRESET_OPTIONS,
  applyCollaborationPreset,
  detectCollaborationPreset,
} from './table-permission-presets'

const REGISTERED = 'registered-group'

describe('applyCollaborationPreset', () => {
  it('fills all twelve actions, NOBODY by default', () => {
    const permissions = applyCollaborationPreset(
      COLLABORATION_PRESET.PRIVATE,
      REGISTERED,
    )

    expect(Object.keys(permissions)).toHaveLength(
      TABLE_PERMISSION_ACTIONS.length,
    )
    for (const action of TABLE_PERMISSION_ACTIONS) {
      expect(permissions[action]).toEqual(nobodyBinding())
    }
  })

  it('opens view and create to the registered group on OPEN', () => {
    const permissions = applyCollaborationPreset(
      COLLABORATION_PRESET.OPEN,
      REGISTERED,
    )

    expect(permissions[TABLE_PERMISSION.VIEW_TABLE]).toEqual(
      groupBinding(REGISTERED),
    )
    expect(permissions[TABLE_PERMISSION.VIEW_ROW]).toEqual(
      groupBinding(REGISTERED),
    )
    expect(permissions[TABLE_PERMISSION.CREATE_ROW]).toEqual(
      groupBinding(REGISTERED),
    )
    expect(permissions[TABLE_PERMISSION.UPDATE_ROW]).toEqual(nobodyBinding())
  })

  it('lets anyone answer a SURVEY but nobody read it', () => {
    const permissions = applyCollaborationPreset(
      COLLABORATION_PRESET.SURVEY,
      REGISTERED,
    )

    expect(permissions[TABLE_PERMISSION.CREATE_ROW]).toEqual(publicBinding())
    expect(permissions[TABLE_PERMISSION.VIEW_ROW]).toEqual(nobodyBinding())
  })

  it('makes reading public on PUBLIC, creating still for the group', () => {
    const permissions = applyCollaborationPreset(
      COLLABORATION_PRESET.PUBLIC,
      REGISTERED,
    )

    expect(permissions[TABLE_PERMISSION.VIEW_TABLE]).toEqual(publicBinding())
    expect(permissions[TABLE_PERMISSION.CREATE_ROW]).toEqual(
      groupBinding(REGISTERED),
    )
  })
})

describe('CSV actions follow the row action they depend on', () => {
  it.each(COLLABORATION_PRESET_OPTIONS)(
    'preset %s: download copies VIEW_ROW and upload copies CREATE_ROW',
    (preset) => {
      const permissions = applyCollaborationPreset(preset, REGISTERED)

      expect(permissions[TABLE_PERMISSION.EXPORT_ROW_CSV]).toEqual(
        permissions[TABLE_PERMISSION.VIEW_ROW],
      )
      expect(permissions[TABLE_PERMISSION.IMPORT_ROW_CSV]).toEqual(
        permissions[TABLE_PERMISSION.CREATE_ROW],
      )
    },
  )
})

describe('detectCollaborationPreset', () => {
  it('round-trips every selectable preset', () => {
    for (const preset of [
      COLLABORATION_PRESET.PRIVATE,
      COLLABORATION_PRESET.RESTRICTED,
      COLLABORATION_PRESET.OPEN,
      COLLABORATION_PRESET.PUBLIC,
      COLLABORATION_PRESET.SURVEY,
    ]) {
      expect(
        detectCollaborationPreset(
          applyCollaborationPreset(preset, REGISTERED),
          REGISTERED,
        ),
      ).toBe(preset)
    }
  })

  it('is CUSTOM when one binding differs from every preset', () => {
    const permissions = {
      ...applyCollaborationPreset(COLLABORATION_PRESET.PRIVATE, REGISTERED),
      [TABLE_PERMISSION.REMOVE_ROW]: publicBinding(),
    }

    expect(detectCollaborationPreset(permissions, REGISTERED)).toBe(
      COLLABORATION_PRESET.CUSTOM,
    )
  })

  it('is CUSTOM when the group differs from the registered one', () => {
    const permissions = applyCollaborationPreset(
      COLLABORATION_PRESET.OPEN,
      'other-group',
    )

    expect(detectCollaborationPreset(permissions, REGISTERED)).toBe(
      COLLABORATION_PRESET.CUSTOM,
    )
  })

  it('is CUSTOM without permissions or with an action missing', () => {
    expect(detectCollaborationPreset(null, REGISTERED)).toBe(
      COLLABORATION_PRESET.CUSTOM,
    )
    expect(
      detectCollaborationPreset(
        { [TABLE_PERMISSION.VIEW_TABLE]: nobodyBinding() },
        REGISTERED,
      ),
    ).toBe(COLLABORATION_PRESET.CUSTOM)
  })
})
