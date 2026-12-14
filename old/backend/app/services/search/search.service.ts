import { SearchPattern } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

/**
 * Search text preparation for a query. Single source; the same logic existed
 * in 3 places: `SearchNormalizer` (static), a private byte-identical copy
 * in `FieldGroupFilterService` and a delegate in `RowQueryService`, which 7
 * repositories injected whole just to reach this method.
 */
@Service()
export default class SearchService {
  /**
   * Escapes the regex metacharacters. Required in any `$regex` built
   * from user input; without it the term is interpreted as a
   * pattern (ReDoS / regex injection).
   */
  escape(value: string): string {
    return SearchPattern.escape(value)
  }

  /**
   * The escaped term with each accentable vowel/consonant swapped for a class
   * that matches all variants: accent- and case-insensitive search.
   *
   * The term is cut at 100 characters before the expansion. Each vowel becomes a
   * class of up to 6 characters, so without the cut a long term comes out of here as
   * kilobytes of unanchored regex sweeping the whole collection.
   */
  normalize(search: string): string {
    return SearchPattern.normalize(search)
  }
}
