export const MENU_ITEM_TYPE = {
  TABLE: 'TABLE',
  PAGE: 'PAGE',
  FORM: 'FORM',
  EXTERNAL: 'EXTERNAL',
  SEPARATOR: 'SEPARATOR',
  EXTENSION_MODULE: 'EXTENSION_MODULE',
} as const

export type MenuItemType = (typeof MENU_ITEM_TYPE)[keyof typeof MENU_ITEM_TYPE]

export const MENU_ITEM_TYPES: ReadonlyArray<MenuItemType> =
  Object.values(MENU_ITEM_TYPE)
