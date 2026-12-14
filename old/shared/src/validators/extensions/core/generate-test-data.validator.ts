import { z } from '../../../validator.js'

/** The schema pieces of the generate-test-data extension: Zod factories its validators share. */
export class GenerateTestDataSchemas {
  static readonly generateTestData = () => {
    return {
      tableId: z.string().trim().min(1).max(255),
      quantity: z.number().int().min(1).max(10_000_000_000_000),
    }
  }

  /** `:jobId` of the status route; before it only existed as hand-written JSON Schema. */
  static readonly generateTestDataStatusParams = () => {
    return {
      jobId: z.string().trim().min(1).max(255),
    }
  }
}

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const GenerateTestDataEstimateValidator = z.object(
  GenerateTestDataSchemas.generateTestData(),
)

export const GenerateTestDataGenerateValidator = z.object(
  GenerateTestDataSchemas.generateTestData(),
)

export const GenerateTestDataStatusValidator = z.object(
  GenerateTestDataSchemas.generateTestDataStatusParams(),
)
