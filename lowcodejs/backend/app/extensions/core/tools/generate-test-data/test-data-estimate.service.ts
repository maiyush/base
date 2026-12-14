import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { Env } from '#start/env'

/** Absolute ceiling of physical inserts, regardless of the budget. */
export const HARD_REAL_CAP = 1_000_000

/** `insertMany` batch (it is also the peak of rows in memory at a time). */
export const BATCH_SIZE = 1_000

/**
 * The field as the estimate needs it: only what changes the row size.
 * `type`/`format` are the core enums -- widening to `string` let a made-up
 * key through in the size tables.
 */
export type LooseField = {
  native?: boolean
  type?: ValueOf<typeof FIELD_TYPE>
  format?: ValueOf<typeof FIELD_FORMAT> | null
  slug?: string
}

export type LooseTable = {
  fields?: LooseField[]
}

export type TestDataEstimate = {
  requested: number
  rowBytes: number
  realTargetQuantity: number
  simulatedQuantity: number
  estimatedRealBytes: number
  estimatedRealBytesHuman: string
  cappedBy: 'requested' | 'hard_cap' | 'budget'
  willSimulate: boolean
  warnings: string[]
}

/** Base overhead per document in Mongo: _id, timestamps, trashed, __v, etc. */
const BASE_DOC_OVERHEAD_BYTES = 150
/** BSON overhead per field key (name + type). */
const FIELD_KEY_OVERHEAD_BYTES = 8

/** TEXT_SHORT: the size comes from the `format`, which decides the generated mock. A format
 *  missing from here uses the default of 50 -- it is the list of TEXT_SHORT formats,
 *  not of all formats, so it stays partial on purpose. */
const BYTES_BY_TEXT_SHORT_FORMAT: Partial<
  Record<ValueOf<typeof FIELD_FORMAT>, number>
> = {
  [FIELD_FORMAT.EMAIL]: 30,
  [FIELD_FORMAT.URL]: 45,
  [FIELD_FORMAT.INTEGER]: 8,
  [FIELD_FORMAT.DECIMAL]: 10,
  [FIELD_FORMAT.PHONE]: 12,
  [FIELD_FORMAT.CNPJ]: 15,
  [FIELD_FORMAT.CPF]: 12,
}

/**
 * Bytes of the value of each type, mirroring the mock of `generateMockRow`. `0` =
 * takes no space (the type does not enter the generated payload, or it is native and the loop
 * already skips it).
 *
 * TOTAL map over `FIELD_TYPE`: a new type does not compile without deciding its
 * size, instead of silently becoming an underestimated row.
 */
const BYTES_BY_FIELD_TYPE = {
  [FIELD_TYPE.DATE]: 28,
  // array with an ObjectId/string
  [FIELD_TYPE.DROPDOWN]: 30,
  [FIELD_TYPE.RELATIONSHIP]: 30,
  [FIELD_TYPE.USER]: 30,
  [FIELD_TYPE.USER_GROUP]: 30,
  [FIELD_TYPE.FILE]: 30,
  [FIELD_TYPE.FIELD_GROUP]: 4, // array vazio

  // No generated mock: they do not enter the payload.
  [FIELD_TYPE.TEXT_SHORT]: 0, // decidido pelo `format`, acima
  [FIELD_TYPE.TEXT_LONG]: 0, // decidido pelo `format`, acima
  [FIELD_TYPE.CATEGORY]: 0,
  [FIELD_TYPE.REACTION]: 0,
  [FIELD_TYPE.EVALUATION]: 0,
  [FIELD_TYPE.HTML_CONTENT]: 0,

  // NATIVE: the loop skips `field.native` before consulting the table.
  [FIELD_TYPE.CREATOR]: 0,
  [FIELD_TYPE.IDENTIFIER]: 0,
  [FIELD_TYPE.CREATED_AT]: 0,
  [FIELD_TYPE.UPDATED_AT]: 0,
  [FIELD_TYPE.UPDATER]: 0,
  [FIELD_TYPE.TRASHED_AT]: 0,
  [FIELD_TYPE.STATUS]: 0,
} as const satisfies Record<ValueOf<typeof FIELD_TYPE>, number>

@Service()
export default class TestDataEstimateService {
  /**
   * Byte budget for the real physical insert. Default ~1 GiB; it can be
   * overridden via the `GENERATE_TEST_DATA_MAX_BYTES` env. It is what protects "heavy"
   * schemas: large rows reduce how many records fit in the budget.
   */
  getStorageBudgetBytes(): number {
    const raw = Number(Env.GENERATE_TEST_DATA_MAX_BYTES)
    if (Number.isFinite(raw) && raw > 0) return raw
    return 1024 * 1024 * 1024 // 1 GiB
  }

  /** Estimated bytes of the VALUE of a field, mirroring `generateMockRow`. */
  private estimateFieldValueBytes(field: LooseField): number {
    if (field.type === FIELD_TYPE.TEXT_SHORT) {
      if (!field.format) return 50
      return BYTES_BY_TEXT_SHORT_FORMAT[field.format] ?? 50
    }

    if (field.type === FIELD_TYPE.TEXT_LONG) {
      if (field.format === FIELD_FORMAT.RICH_TEXT) return 110
      return 130
    }

    if (!field.type) return 0
    return BYTES_BY_FIELD_TYPE[field.type]
  }

  /** Estimated average size (bytes) of a row generated for the table. */
  estimateRowSizeBytes(table: LooseTable): number {
    let bytes = BASE_DOC_OVERHEAD_BYTES

    for (const field of table.fields ?? []) {
      if (field.native) continue
      const valueBytes = this.estimateFieldValueBytes(field)
      if (valueBytes === 0) continue
      const keyBytes = (field.slug?.length ?? 12) + FIELD_KEY_OVERHEAD_BYTES
      bytes += valueBytes + keyBytes
    }

    return bytes
  }

  /**
   * Ceiling of physical inserts for the table: the smallest among the requested quantity,
   * the absolute ceiling and what fits in the byte budget.
   */
  resolveRealTargetQuantity(rowBytes: number, quantity: number): number {
    return Math.min(quantity, HARD_REAL_CAP, this.budgetCap(rowBytes))
  }

  /** How many rows of `rowBytes` fit in the byte budget (at least 1). */
  private budgetCap(rowBytes: number): number {
    return Math.max(
      1,
      Math.floor(this.getStorageBudgetBytes() / Math.max(1, rowBytes)),
    )
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    const units = ['KB', 'MB', 'GB', 'TB']
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024
      unit += 1
    }
    let human = value.toFixed(1)
    if (value >= 100) human = String(Math.round(value))
    return `${human} ${units[unit]}`
  }

  /** Builds the estimate shown to the user BEFORE firing the generation. */
  buildEstimate(
    t: Translate,
    table: LooseTable,
    quantity: number,
  ): TestDataEstimate {
    const rowBytes = this.estimateRowSizeBytes(table)
    const realTargetQuantity = this.resolveRealTargetQuantity(
      rowBytes,
      quantity,
    )
    const simulatedQuantity = Math.max(0, quantity - realTargetQuantity)
    const estimatedRealBytes = realTargetQuantity * rowBytes
    const willSimulate = simulatedQuantity > 0

    const budgetCap = this.budgetCap(rowBytes)
    let cappedBy: TestDataEstimate['cappedBy'] = 'requested'
    if (realTargetQuantity < quantity) {
      cappedBy = 'hard_cap'
      if (budgetCap < HARD_REAL_CAP) cappedBy = 'budget'
    }

    const warnings: string[] = []

    if (willSimulate) {
      warnings.push(
        t({
          key: 'ext_core.test_data_simulated',
          params: { real: realTargetQuantity, simulated: simulatedQuantity },
        }),
      )
    }

    if (cappedBy === 'budget') {
      warnings.push(
        t({
          key: 'ext_core.test_data_budget_cap',
          params: {
            budget: this.formatBytes(this.getStorageBudgetBytes()),
            row: this.formatBytes(rowBytes),
          },
        }),
      )
    }

    if (estimatedRealBytes >= 200 * 1024 * 1024) {
      warnings.push(
        t({
          key: 'ext_core.test_data_slow_insert',
          params: { size: this.formatBytes(estimatedRealBytes) },
        }),
      )
    }

    return {
      requested: quantity,
      rowBytes,
      realTargetQuantity,
      simulatedQuantity,
      estimatedRealBytes,
      estimatedRealBytesHuman: this.formatBytes(estimatedRealBytes),
      cappedBy,
      willSimulate,
      warnings,
    }
  }
}
