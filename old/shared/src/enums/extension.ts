export const EXTENSION_TYPE = {
  PLUGIN: 'PLUGIN',
  MODULE: 'MODULE',
  TOOL: 'TOOL',
} as const

export type ExtensionType = (typeof EXTENSION_TYPE)[keyof typeof EXTENSION_TYPE]

export const EXTENSION_TYPES: ReadonlyArray<ExtensionType> =
  Object.values(EXTENSION_TYPE)
