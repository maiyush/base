import type { FeatureResponse } from '#core/openapi/types'
import { CONDITIONAL_FIELDS_CONFIG_MODEL } from '#extensions/forms/plugins/conditional-fields/models/conditional-fields-config'

export default {
  'forms/plugins/conditional-fields': {
    model: CONDITIONAL_FIELDS_CONFIG_MODEL,
  },
} satisfies Record<string, FeatureResponse>
