/** The template that always exists; the system falls back to it when the active one disappears. */
export const TEMPLATE_DEFAULT_ID = 'default'

/** What a template lets the MASTER adjust without editing CSS. */
export const TEMPLATE_CUSTOMIZABLE = {
  PRIMARY: 'primary',
  RADIUS: 'radius',
  FONT_SANS: 'fontSans',
} as const

export type TemplateCustomizable =
  (typeof TEMPLATE_CUSTOMIZABLE)[keyof typeof TEMPLATE_CUSTOMIZABLE]

export const TEMPLATE_CUSTOMIZABLES: ReadonlyArray<TemplateCustomizable> =
  Object.values(TEMPLATE_CUSTOMIZABLE)

/** System families, always accepted besides the ones the manifest declares. */
export const TEMPLATE_SYSTEM_FONTS = [
  'Georgia',
  'Arial',
  'Verdana',
  'Trebuchet MS',
  'Courier New',
] as const

/** Range of the adjustable corner radius, in `rem`. */
export const TEMPLATE_RADIUS_RANGE = { min: 0, max: 1.5 } as const
