import { z, requiredText } from '../../../validator.js'

/** The schema pieces of the conditional-fields extension: Zod factories its validators share. */
export class ConditionalFieldsSchemas {
  private static readonly conditionalFieldRule = () => {
    return z.object({
      id: requiredText(),
      label: z.string().trim().max(255).optional(),
      sourceFieldId: requiredText(),
      sourceFieldSlug: requiredText(),
      sourceValue: requiredText(2048),
      showFieldIds: z.array(requiredText()).default([]),
      hideFieldIds: z.array(requiredText()).default([]),
    })
  }

  static readonly updateConditionalFieldsConfig = () => {
    return {
      rules: z
        .array(ConditionalFieldsSchemas.conditionalFieldRule())
        .default([]),
    }
  }
}

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const ConditionalFieldsUpdateConfigValidator = z.object(
  ConditionalFieldsSchemas.updateConditionalFieldsConfig(),
)
