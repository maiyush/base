import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import SlugService from '#services/slug/slug.service'

import { isOptionFieldType } from './_shared.source'
import type { MatchCandidate } from './auto-match.service'
import CascadeAutoMatchService from './auto-match.service'
import { UNSUPPORTED_REASON } from './ir.types'
import type { SourceField } from './ir.types'
import type { SourceTable } from './ir.types'
import type {
  PlanFieldDefinition,
  FieldSuggestion,
  PlanFieldMapping,
} from './plan.types'
import type { PlanScope, PlanTable } from './plan.types'
import FieldTypeCompatService from './type-compat.service'

/** What the diff layer needs to know about a TARGET table. */
export type TargetFieldSnapshot = {
  id: string
  name: string
  slug: string
  type: string
  options: Array<{ id: string; label: string }> | null
}

export type TargetTableSnapshot = {
  id: string
  name: string
  slug: string
  fields: TargetFieldSnapshot[]
}

export type BuildTableInput = {
  /** The plan owner language: the suggestion reason is written in it. */
  t: Translate
  sourceTable: SourceTable
  /** `null` when the table is going to be created at the target. */
  target: TargetTableSnapshot | null
  /** Name of the table to create. Only used when `target` is `null`. */
  createName?: string
  scope: PlanScope
  filter?: string | null
}

export type BuildTableResult = {
  table: PlanTable
  suggestions: FieldSuggestion[]
}

/**
 * Diff: compares the source IR with the target and produces the suggested pairing.
 *
 * Pure logic, without I/O; the use-case reads the database. That is what makes this
 * layer testable in isolation, which was the requirement.
 *
 * The suggestion **never** proposes an incompatible pair: when the matrix returns
 * `error`, the field falls into `ignore` with the reason attached, and not into `map`. An
 * incompatible `map` can only show up if the user edits the plan by hand, and then
 * the dry-run/apply validation is what blocks it.
 */
@Service()
export default class DiffPlanService {
  constructor(
    private readonly autoMatch: CascadeAutoMatchService,
    private readonly typeCompat: FieldTypeCompatService,
    private readonly slug: SlugService,
  ) {}

  private toCandidate(field: { name: string; slug: string }): MatchCandidate {
    return { key: field.slug, name: field.name, slug: field.slug }
  }

  /**
   * Field to create at the target from the source field.
   *
   * The selection options are created with the **same ids as the source**. That
   * makes `valueMaps` unnecessary for the freshly created field: if the identifiers are
   * the same on both sides, the stored value is already the right value.
   */
  private toDefinition(
    field: SourceField,
    takenSlugs: string[],
  ): PlanFieldDefinition {
    let dropdown: PlanFieldDefinition['dropdown'] = null
    if (isOptionFieldType(field.type) && field.options) {
      dropdown = field.options.map((option) => ({
        id: option.id,
        label: option.label,
      }))
    }

    return {
      name: field.name,
      slug: this.slug.unique(field.name, takenSlugs, field.slug),
      type: field.type,
      format: field.format,
      multiple: field.multiple,
      required: field.required,
      dropdown,
    }
  }

  private buildValueMap(
    source: SourceField,
    target: {
      type: string
      options: Array<{ id: string; label: string }> | null
    },
  ): Record<string, string | null> | null {
    if (!isOptionFieldType(source.type)) return null
    if (!isOptionFieldType(target.type)) return null
    if (!source.options || source.options.length === 0) return null

    return this.autoMatch.matchOptions(source.options, target.options ?? [])
  }

  /** Unsupported field: stays out of the plan, with the reason in the suggestion. */
  private ignoreUnsupported(
    t: Translate,
    field: SourceField,
    unsupported: NonNullable<SourceField['unsupported']>,
    mappings: PlanFieldMapping[],
    suggestions: FieldSuggestion[],
  ): void {
    mappings.push({ source: field.slug, action: 'ignore' })
    suggestions.push({
      source: field.slug,
      target: null,
      confidence: 0,
      strategy: 'unmapped',
      compat: 'error',
      reason: t(UNSUPPORTED_REASON[unsupported]),
    })
  }

  /**
   * Field to create at the target (slug disambiguated against `takenSlugs`, which
   * grows) and the suggestion that explains it; confidence, strategy, compatibility
   * and reason belong to the caller.
   */
  private pushCreate(
    field: SourceField,
    takenSlugs: string[],
    mappings: PlanFieldMapping[],
    suggestions: FieldSuggestion[],
    suggestion: Pick<
      FieldSuggestion,
      'confidence' | 'strategy' | 'compat' | 'reason'
    >,
  ): void {
    const definition = this.toDefinition(field, takenSlugs)
    takenSlugs.push(definition.slug)

    mappings.push({ source: field.slug, action: 'create', as: definition })
    suggestions.push({
      source: field.slug,
      target: definition.slug,
      ...suggestion,
    })
  }

  /** Where the plan's table reads from, at the source. */
  private tableSource(
    input: BuildTableInput,
  ): BuildTableResult['table']['source'] {
    return {
      id: input.sourceTable.id,
      slug: input.sourceTable.slug,
      collection: input.sourceTable.collection,
    }
  }

  /** New table at the target: every importable field enters as `create`. */
  private buildForNewTable(input: BuildTableInput): BuildTableResult {
    const mappings: PlanFieldMapping[] = []
    const suggestions: FieldSuggestion[] = []
    const takenSlugs: string[] = []

    for (const field of input.sourceTable.fields) {
      if (field.unsupported) {
        this.ignoreUnsupported(
          input.t,
          field,
          field.unsupported,
          mappings,
          suggestions,
        )
        continue
      }

      this.pushCreate(field, takenSlugs, mappings, suggestions, {
        confidence: 1,
        strategy: 'exact-slug',
        compat: 'ok',
        reason: null,
      })
    }

    return {
      table: {
        source: this.tableSource(input),
        target: {
          create: true,
          name: input.createName ?? input.sourceTable.name,
        },
        scope: input.scope,
        fields: mappings,
        filter: input.filter ?? null,
      },
      suggestions,
    }
  }

  /** Existing table: pairing cascade, then creation of what was left. */
  private buildForExistingTable(
    input: BuildTableInput,
    target: TargetTableSnapshot,
  ): BuildTableResult {
    const importable = input.sourceTable.fields.filter(
      (field) => !field.unsupported,
    )

    const matches = this.autoMatch.matchAll(
      importable.map((field) => this.toCandidate(field)),
      target.fields.map((field) => this.toCandidate(field)),
    )

    const targetBySlug = new Map(
      target.fields.map((field) => [field.slug, field]),
    )

    const mappings: PlanFieldMapping[] = []
    const suggestions: FieldSuggestion[] = []
    const valueMaps: Record<string, Record<string, string | null>> = {}
    const takenSlugs = target.fields.map((field) => field.slug)

    for (const field of input.sourceTable.fields) {
      if (field.unsupported) {
        this.ignoreUnsupported(
          input.t,
          field,
          field.unsupported,
          mappings,
          suggestions,
        )
        continue
      }

      const match = matches.get(field.slug)
      const candidate = match?.target

      let targetField: TargetFieldSnapshot | undefined
      if (candidate) targetField = targetBySlug.get(candidate)

      if (targetField) {
        const compat = this.typeCompat.check(field.type, targetField.type)

        // An incompatible pair never becomes a `map` suggestion: the field falls back to
        // creation (if possible) or stays out, but with the reason visible.
        if (compat.status !== 'error') {
          mappings.push({
            source: field.slug,
            action: 'map',
            target: targetField.slug,
          })
          suggestions.push({
            source: field.slug,
            target: targetField.slug,
            confidence: match?.confidence ?? 0,
            strategy: match?.strategy ?? 'unmapped',
            compat: compat.status,
            reason: compat.reason && input.t(compat.reason),
          })

          const valueMap = this.buildValueMap(field, targetField)
          if (valueMap) valueMaps[field.slug] = valueMap

          continue
        }

        this.pushCreate(field, takenSlugs, mappings, suggestions, {
          confidence: 0,
          strategy: 'unmapped',
          compat: 'warning',
          reason: input.t({
            key: 'ext_core.ii_suggest_new_field',
            params: {
              reason: input.t(compat.reason ?? 'ext_core.ii_type_blocked'),
            },
          }),
        })
        continue
      }

      this.pushCreate(field, takenSlugs, mappings, suggestions, {
        confidence: 0,
        strategy: 'unmapped',
        compat: 'ok',
        reason: null,
      })
    }

    const table = {
      source: this.tableSource(input),
      target: { id: target.id },
      scope: input.scope,
      fields: mappings,
      filter: input.filter ?? null,
    }

    if (Object.keys(valueMaps).length === 0) return { table, suggestions }

    return { table: { ...table, valueMaps }, suggestions }
  }

  buildTable(input: BuildTableInput): BuildTableResult {
    if (!input.target) return this.buildForNewTable(input)
    return this.buildForExistingTable(input, input.target)
  }
}
