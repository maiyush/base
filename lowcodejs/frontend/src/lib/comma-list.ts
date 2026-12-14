/** Comma-separated list, trimmed and without empty items. */
export function splitCommaList(raw: string | undefined): Array<string> {
  return (raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}
