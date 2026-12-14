/** The installation language. */
export const LOCALE = {
  PT_BR: 'pt-br',
  EN_US: 'en-us',
} as const

export type Locale = (typeof LOCALE)[keyof typeof LOCALE]

export const LOCALES: ReadonlyArray<Locale> = Object.values(LOCALE)
