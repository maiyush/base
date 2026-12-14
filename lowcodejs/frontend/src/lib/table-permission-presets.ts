import { TABLE_PERMISSION_ACTIONS } from '#/lib/constant'
import { TABLE_PERMISSION } from '#/lib/entity'
import { groupBinding, nobodyBinding, publicBinding } from '#/lib/permission'
import { m } from '#/paraglide/messages.js'
import type { PermissionBinding, ValueOf } from '@lowcodejs/shared'

// Collaboration presets (a shortcut that fills the table's 10 bindings). Derived
// from the specification's "Colaboração" sheet:
// - "owner and guests": NOBODY (access comes from the member roles)
// - "signed-in user / all groups": GROUP(Registered)
// - "visitor": PUBLIC
export const COLLABORATION_PRESET = {
  PRIVATE: 'PRIVATE',
  RESTRICTED: 'RESTRICTED',
  OPEN: 'OPEN',
  PUBLIC: 'PUBLIC',
  SURVEY: 'SURVEY',
  CUSTOM: 'CUSTOM',
} as const

export type CollaborationPreset = ValueOf<typeof COLLABORATION_PRESET>

export const COLLABORATION_PRESET_LABEL = {
  [COLLABORATION_PRESET.PRIVATE]: m.tables_preset_private,
  [COLLABORATION_PRESET.RESTRICTED]: m.tables_preset_restricted,
  [COLLABORATION_PRESET.OPEN]: m.tables_preset_open,
  [COLLABORATION_PRESET.PUBLIC]: m.tables_preset_public,
  [COLLABORATION_PRESET.SURVEY]: m.tables_preset_survey,
  [COLLABORATION_PRESET.CUSTOM]: m.tables_preset_custom,
} satisfies Record<CollaborationPreset, () => string>

// Selectable presets (CUSTOM is not applicable: it means "matches none").
export const COLLABORATION_PRESET_OPTIONS: Array<CollaborationPreset> = [
  COLLABORATION_PRESET.PRIVATE,
  COLLABORATION_PRESET.RESTRICTED,
  COLLABORATION_PRESET.OPEN,
  COLLABORATION_PRESET.PUBLIC,
  COLLABORATION_PRESET.SURVEY,
]

type PresetOverrides = Partial<
  Record<ValueOf<typeof TABLE_PERMISSION>, PermissionBinding>
>

/**
 * What each preset allows on top of "all NOBODY". CUSTOM has no rule of its
 * own: it is the label for "matches none".
 */
const PRESET_OVERRIDES: Record<
  CollaborationPreset,
  (registeredGroupId: string | null) => PresetOverrides
> = {
  [COLLABORATION_PRESET.PRIVATE]: () => ({}),
  [COLLABORATION_PRESET.RESTRICTED]: (registeredGroupId) => ({
    [TABLE_PERMISSION.VIEW_TABLE]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.VIEW_ROW]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: groupBinding(registeredGroupId),
  }),
  [COLLABORATION_PRESET.OPEN]: (registeredGroupId) => ({
    [TABLE_PERMISSION.VIEW_TABLE]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.VIEW_ROW]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.CREATE_ROW]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.IMPORT_ROW_CSV]: groupBinding(registeredGroupId),
  }),
  [COLLABORATION_PRESET.PUBLIC]: (registeredGroupId) => ({
    [TABLE_PERMISSION.VIEW_TABLE]: publicBinding(),
    [TABLE_PERMISSION.VIEW_ROW]: publicBinding(),
    [TABLE_PERMISSION.CREATE_ROW]: groupBinding(registeredGroupId),
    [TABLE_PERMISSION.EXPORT_ROW_CSV]: publicBinding(),
    [TABLE_PERMISSION.IMPORT_ROW_CSV]: groupBinding(registeredGroupId),
  }),
  [COLLABORATION_PRESET.SURVEY]: () => ({
    [TABLE_PERMISSION.CREATE_ROW]: publicBinding(),
    [TABLE_PERMISSION.IMPORT_ROW_CSV]: publicBinding(),
  }),
  [COLLABORATION_PRESET.CUSTOM]: () => ({}),
}

// Builds the map of the 12 actions from a preset. Starts everything at NOBODY and
// overrides View/Create and, with the same value, Download/Upload CSV.
export function applyCollaborationPreset(
  preset: CollaborationPreset,
  registeredGroupId: string | null,
): Record<string, PermissionBinding> {
  const permissions: Record<string, PermissionBinding> = {}
  for (const action of TABLE_PERMISSION_ACTIONS) {
    permissions[action] = nobodyBinding()
  }
  return { ...permissions, ...PRESET_OVERRIDES[preset](registeredGroupId) }
}

function bindingsEqual(
  a: PermissionBinding | undefined,
  b: PermissionBinding | undefined,
): boolean {
  // `b` comes from `applyCollaborationPreset`, which fills the 10 actions; the
  // check only makes that explicit.
  if (!a || !b) return false
  if (a.kind !== b.kind) return false
  return (a.group ?? null) === (b.group ?? null)
}

// Detects which preset the current map matches (to reflect the selection). If
// it matches none, returns CUSTOM.
export function detectCollaborationPreset(
  permissions: Record<string, PermissionBinding> | null | undefined,
  registeredGroupId: string | null,
): CollaborationPreset {
  if (!permissions) return COLLABORATION_PRESET.CUSTOM

  for (const preset of COLLABORATION_PRESET_OPTIONS) {
    const expected = applyCollaborationPreset(preset, registeredGroupId)
    const matches = TABLE_PERMISSION_ACTIONS.every((action) =>
      bindingsEqual(permissions[action], expected[action]),
    )
    if (matches) return preset
  }

  return COLLABORATION_PRESET.CUSTOM
}
