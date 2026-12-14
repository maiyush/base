/** The input `accept`; with no configured extension, `undefined` (accepts everything). */
export function fileExtensionsToAccept(
  extensions: ReadonlyArray<string> | undefined,
): string | undefined {
  if (!extensions?.length) return undefined
  return extensions.map((ext) => `.${ext}`).join(',')
}
