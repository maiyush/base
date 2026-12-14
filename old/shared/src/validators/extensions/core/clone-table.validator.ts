import { z, requiredText, ValidatorRules } from '../../../validator.js'

/** The schema pieces of the clone-table extension: Zod factories its validators share. */
export class CloneTableSchemas {
  /**
   * Cloning accepts one table (`baseTableId`) or several (`baseTableIds`), and
   * at least one of the two forms must arrive. The error comes out on `baseTableIds`
   * -- the field of the screen that lists the tables.
   */
  static readonly someBaseTable = <Shape extends z.ZodRawShape>(
    schema: z.ZodObject<Shape>,
  ) => {
    return ValidatorRules.listOrSibling(
      schema,
      'baseTableIds',
      'baseTableId',
      'someBaseTable',
    )
  }

  static readonly cloneTable = () => {
    return {
      baseTableId: z.string().trim().max(255).optional(),
      baseTableIds: z.array(requiredText()).min(1).optional(),
      copyDataTableIds: z.array(requiredText()).default([]),
      // Required, by product decision: it is the prefix of each clone
      // (`<name><template name>`), and the screen suggests it and marks it as such. The
      // The screen mirrors the ceiling and the pattern (`clone-table/index.tsx`).
      name: z
        .string()
        .trim()
        .min(1)
        .max(40)
        .regex(/^[a-zA-ZáàâãéèêíïóôõöúçÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ0-9\s\-_]*$/),
    }
  }
}

export type CloneTablePayload = z.infer<typeof CloneTableCreateValidator>

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const CloneTableCreateValidator = CloneTableSchemas.someBaseTable(
  z.object(CloneTableSchemas.cloneTable()),
)
