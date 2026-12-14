import { Service } from 'fastify-decorators'

import SlugService from '#services/slug/slug.service'

import type { MatchStrategy } from './plan.types'

/** One side of the pairing; it serves for table and for field. */
export type MatchCandidate = {
  /** Key returned in the result: slug for table, slug for field. */
  key: string
  name: string
  slug: string
}

export type MatchResult = {
  target: string | null
  confidence: number
  strategy: MatchStrategy
}

/**
 * Below this the suggestion gets in the way more than it helps.
 *
 * 0.6 is the value that makes `nome_completo` match `nome` (token Dice =
 * 0.67) without letting `data_inicio` through with `data_fim` (0.5) nor
 * `nome_completo` with `nome_fantasia` (0.5). It is not a magic number: it is the
 * interval between "one more qualifier" and "two different sibling fields".
 */
const SIMILARITY_THRESHOLD = 0.6

const CONFIDENCE_EXACT_SLUG = 1
const CONFIDENCE_NORMALIZED_NAME = 0.9

const UNMAPPED: MatchResult = {
  target: null,
  confidence: 0,
  strategy: 'unmapped',
}

type ScoredPair = {
  source: string
  target: string
  confidence: number
  strategy: MatchStrategy
}

/**
 * Cascading automatic pairing, stopping at the first criterion that matches:
 *
 * 1. identical slug ........................... confidence 1.00
 * 2. equal normalized name (no case, no
 *    accent, no separator) .................... confidence 0.90
 * 3. similarity above the threshold ........... confidence = the measure itself
 *
 * Whatever does not reach the threshold stays `unmapped` and goes up for the user to resolve.
 * Every suggestion carries the confidence: the screen shows it, and the operator decides whether
 * to trust it.
 *
 * The pairing is **injective**: a target field never receives two source fields.
 * The assignment is greedy, from the most confident pair to the least.
 */
@Service()
export default class CascadeAutoMatchService {
  constructor(private readonly slug: SlugService) {}

  /**
   * SlugService's `toAscii` already does NFKD and removes diacritics; the
   * rest is removing everything that is not alphanumeric, so that `nome_completo`,
   * `Nome Completo` and `nome-completo` collapse into the same form.
   */
  normalize(value: string): string {
    return this.slug
      .toAscii(value)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  }

  /** Levenshtein distance, with a single memory row instead of the matrix. */
  private distance(left: string, right: string): number {
    if (left === right) return 0
    if (left.length === 0) return right.length
    if (right.length === 0) return left.length

    let previous = Array.from({ length: right.length + 1 }, (_, i) => i)

    for (let i = 1; i <= left.length; i += 1) {
      const current = [i]

      for (let j = 1; j <= right.length; j += 1) {
        // Both rows are filled entirely before the read; the `?? 0`
        // only satisfies `noUncheckedIndexedAccess`.
        const diagonal = previous[j - 1] ?? 0
        let substitution = diagonal + 1
        if (left[i - 1] === right[j - 1]) substitution = diagonal

        current[j] = Math.min(
          (current[j - 1] ?? 0) + 1,
          (previous[j] ?? 0) + 1,
          substitution,
        )
      }

      previous = current
    }

    return previous[right.length] ?? 0
  }

  /** 1 = identical, 0 = nothing in common. */
  private similarity(left: string, right: string): number {
    const longest = Math.max(left.length, right.length)
    if (longest === 0) return 1
    return 1 - this.distance(left, right) / longest
  }

  /** Words of a name or slug: `Nome Completo` and `nome_completo` give the same. */
  private tokens(value: string): string[] {
    return this.slug
      .toAscii(value)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 0)
  }

  /**
   * Dice coefficient over the words.
   *
   * Levenshtein alone does not solve this plugin's central case: the old
   * installation calls `nome_completo` what the new one calls `nome`. As running text
   * the distance is huge (0.33), but as a set of words one contains the
   * other, and that is what a human sees when looking at the two columns.
   */
  private tokenSimilarity(left: string, right: string): number {
    const leftTokens = new Set(this.tokens(left))
    const rightTokens = new Set(this.tokens(right))

    if (leftTokens.size === 0) return 0
    if (rightTokens.size === 0) return 0

    let shared = 0
    for (const token of leftTokens) {
      if (rightTokens.has(token)) shared += 1
    }

    return (2 * shared) / (leftTokens.size + rightTokens.size)
  }

  /** The cascade for a single pair. Returns `null` when not even the threshold matches. */
  private score(
    source: MatchCandidate,
    target: MatchCandidate,
  ): { confidence: number; strategy: MatchStrategy } | null {
    if (source.slug && source.slug === target.slug) {
      return { confidence: CONFIDENCE_EXACT_SLUG, strategy: 'exact-slug' }
    }

    const sourceName = this.normalize(source.name)
    const targetName = this.normalize(target.name)

    if (sourceName && sourceName === targetName) {
      return {
        confidence: CONFIDENCE_NORMALIZED_NAME,
        strategy: 'normalized-name',
      }
    }

    // Four measures, and the best one counts: text and words, over name and over
    // slug. The name sometimes diverges more than the key, sometimes the opposite.
    const confidence = Math.max(
      this.similarity(sourceName, targetName),
      this.similarity(this.normalize(source.slug), this.normalize(target.slug)),
      this.tokenSimilarity(source.name, target.name),
      this.tokenSimilarity(source.slug, target.slug),
    )

    if (confidence < SIMILARITY_THRESHOLD) return null

    return { confidence, strategy: 'similarity' }
  }

  matchAll(
    sources: MatchCandidate[],
    targets: MatchCandidate[],
  ): Map<string, MatchResult> {
    const pairs: ScoredPair[] = []

    for (const source of sources) {
      for (const target of targets) {
        const scored = this.score(source, target)
        if (!scored) continue

        pairs.push({
          source: source.key,
          target: target.key,
          confidence: scored.confidence,
          strategy: scored.strategy,
        })
      }
    }

    // Greedy: the most confident pair chooses first, and both sides leave the
    // game. Without that, two similar source fields would compete for the same
    // target field and both would be mapped to it.
    pairs.sort((left, right) => right.confidence - left.confidence)

    const result = new Map<string, MatchResult>()
    const takenTargets = new Set<string>()

    for (const pair of pairs) {
      if (result.has(pair.source)) continue
      if (takenTargets.has(pair.target)) continue

      result.set(pair.source, {
        target: pair.target,
        confidence: pair.confidence,
        strategy: pair.strategy,
      })
      takenTargets.add(pair.target)
    }

    for (const source of sources) {
      if (!result.has(source.key)) result.set(source.key, { ...UNMAPPED })
    }

    return result
  }

  /**
   * Selection field options, paired by normalized **label**; the ids
   * differ between installations, the labels tend to be the same.
   * Returns the `source id` mapped to the `target id`, with `null` for what did not match.
   */
  matchOptions(
    sourceOptions: Array<{ id: string; label: string }>,
    targetOptions: Array<{ id: string; label: string }>,
  ): Record<string, string | null> {
    const targetByLabel = new Map<string, string>()
    for (const option of targetOptions) {
      const key = this.normalize(option.label)
      if (key && !targetByLabel.has(key)) targetByLabel.set(key, option.id)
    }

    const map: Record<string, string | null> = {}
    for (const option of sourceOptions) {
      map[option.id] = targetByLabel.get(this.normalize(option.label)) ?? null
    }

    return map
  }
}
