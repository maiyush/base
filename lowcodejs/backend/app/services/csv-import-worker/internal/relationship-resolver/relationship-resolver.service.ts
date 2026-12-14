import { FIELD_TYPE, RowValues } from '@lowcodejs/shared'
import type { Field, Row } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TableRepository } from '#repositories/table/table.repository'
import ReferenceResolverService from '#services/csv-import-worker/internal/reference-resolver/reference-resolver.service'
import type { RelationshipValueResolver } from '#services/field/field.service'
import IdentifierService from '#services/identifier/identifier.service'
import RowService from '#services/row/row.service'

/** Resolves a RELATIONSHIP display value into the corresponding ids. */
export type RelationshipResolver = RelationshipValueResolver

// Field slugs of the target table the CSV value may match, after the
// relationship display field. Equal today to `RELATION_DISPLAY_KEYS`
// by coincidence: that one reads a populated object key, this one looks for a row; and the
// file import (`DISPLAY_CANDIDATE_SLUGS`) accepts `nome` and not `email`.
const DISPLAY_CANDIDATE_FIELDS = [
  'name',
  'title',
  'label',
  'email',
  'slug',
] as const

/**
 * Resolves display values of RELATIONSHIP fields back to
 * ObjectIds during the CSV import.
 *
 * Flow:
 *  1. For each RELATIONSHIP column in the CSV, collects the unique display values.
 *  2. Fetches the matching records in the target table (batch, avoids N+1).
 *  3. Builds a Map<displayLower, objectId> for fast lookup in the rows loop.
 *
 * Design decisions:
 *  - 24-hex values are treated as direct ObjectIds (resolver bypass).
 *  - An ambiguous display value (>1 row) keeps the first match (warn in the log).
 *  - An unresolved display value comes back in `missing`: the row is refused with
 *    the reason, instead of going in without the link.
 */
@Service()
export default class RelationshipResolverService {
  constructor(
    private readonly tables: TableRepository,
    private readonly rowService: RowService,
    private readonly identifier: IdentifierService,
    private readonly references: ReferenceResolverService,
  ) {}

  private buildCandidateSlugs(displayFieldSlug: string): string[] {
    const seen = new Set<string>()
    const slugs: string[] = []
    for (const slug of [displayFieldSlug, ...DISPLAY_CANDIDATE_FIELDS]) {
      if (!seen.has(slug)) {
        seen.add(slug)
        slugs.push(slug)
      }
    }
    return slugs
  }

  private collectDisplayValues(
    col: string,
    csvRows: Record<string, string>[],
  ): string[] {
    const unique = new Set<string>()
    for (const row of csvRows) {
      // A valid id does not go through the mapping: the filter stays out of the cut.
      for (const part of this.references.cellParts(row[col] ?? '')) {
        if (!this.identifier.isValid(part)) unique.add(part)
      }
    }
    return [...unique]
  }

  private buildDisplayToIdMap(
    relRows: Row[],
    candidateSlugs: string[],
    relTableSlug: string,
  ): Map<string, string> {
    const displayToId = new Map<string, string>()
    for (const relRow of relRows) {
      const display = RowValues.displayValueOf(relRow, candidateSlugs)
      if (!display) continue
      const lower = display.toLowerCase()
      if (!displayToId.has(lower)) {
        displayToId.set(lower, relRow._id)
      } else {
        logger.warn(
          `[csv-import:resolver] Valor ambíguo "${display}" na tabela "${relTableSlug}": usando primeiro match`,
        )
      }
    }
    return displayToId
  }

  private buildResolver(
    displayToId: Map<string, string>,
  ): RelationshipResolver {
    return (raw: string): ReturnType<RelationshipResolver> => {
      const ids: string[] = []
      const missing: string[] = []
      for (const part of this.references.cellParts(raw)) {
        if (this.identifier.isValid(part)) {
          ids.push(part)
          continue
        }
        const id = displayToId.get(part.toLowerCase())
        if (id) ids.push(id)
        else missing.push(part)
      }
      return { ids, missing }
    }
  }

  async build(
    csvRows: Array<Record<string, string>>,
    fieldMap: Map<string, Field>,
  ): Promise<Map<string, RelationshipResolver>> {
    const resolverMap = new Map<string, RelationshipResolver>()

    for (const [col, field] of fieldMap) {
      if (field.type !== FIELD_TYPE.RELATIONSHIP) continue
      if (!field.relationship) continue

      const relTableSlug = field.relationship.table.slug
      const displayFieldSlug = field.relationship.field.slug
      const candidateSlugs = this.buildCandidateSlugs(displayFieldSlug)
      const displayValues = this.collectDisplayValues(col, csvRows)

      const relatedTable = await this.tables.activeDetailBySlug(relTableSlug)
      if (!relatedTable) {
        resolverMap.set(col, (raw: string) => ({
          ids: [],
          missing: this.references.cellParts(raw),
        }))
        continue
      }

      let displayToId = new Map<string, string>()
      if (displayValues.length > 0) {
        const relRows = await this.rowService.findManyByFieldValues(
          relatedTable,
          candidateSlugs,
          displayValues,
        )
        displayToId = this.buildDisplayToIdMap(
          relRows,
          candidateSlugs,
          relTableSlug,
        )
      }

      resolverMap.set(col, this.buildResolver(displayToId))
    }

    return resolverMap
  }
}
