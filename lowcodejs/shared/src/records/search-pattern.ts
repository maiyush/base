/**
 * The search term as an accent-insensitive, escaped regex source. The Mongo
 * repositories and the `SearchService` share it: the rule exists once.
 */
const REGEX_METACHARACTERS = /[.*+?^${}()|[\]\\]/g

/**
 * Ceiling of the term, applied BEFORE the accent expansion.
 *
 * Each vowel becomes a class of up to 6 characters: a 255-char term comes out
 * of here as ~1.8 KB of unanchored regex, and Mongo runs it against each
 * document of the collection. The cost is in the database, and the input is the query string.
 *
 * The term is cut, not refused: search is a prefix by nature, and 100
 * characters are already more than any search box produces.
 */
const MAX_SEARCH_LENGTH = 100

// Each accentable letter becomes the class that matches all its variants.
const ACCENT_CLASSES: ReadonlyArray<readonly [RegExp, string]> = [
  [/a/gi, '[aáàâãä]'],
  [/e/gi, '[eéèêë]'],
  [/i/gi, '[iíìîï]'],
  [/o/gi, '[oóòôõö]'],
  [/u/gi, '[uúùûü]'],
  [/c/gi, '[cç]'],
  [/n/gi, '[nñ]'],
]

export class SearchPattern {
  static escape(value: string): string {
    return value.replace(REGEX_METACHARACTERS, '\\$&')
  }

  static normalize(search: string): string {
    // The cut comes before the escape and the expansion: cutting afterwards does not avoid the
    // cost, it only hides the size.
    let result = SearchPattern.escape(search.slice(0, MAX_SEARCH_LENGTH))

    for (const [pattern, replacement] of ACCENT_CLASSES) {
      result = result.replace(pattern, replacement)
    }

    return result
  }
}
