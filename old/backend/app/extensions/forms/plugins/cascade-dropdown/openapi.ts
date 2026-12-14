import { OpenApiModelSchema } from '#core/openapi/model-schema'
import { OpenApiDocs } from '#core/openapi/types'
import type { FeatureResponse } from '#core/openapi/types'
import { CASCADE_DROPDOWN_CONFIG_MODEL } from '#extensions/forms/plugins/cascade-dropdown/models/cascade-dropdown-config'

export default {
  // `nullable`: a field without config answers `null` on the GET, and
  // `fast-json-stringify` serialized the `null` against the object schema as
  // `{}` — the client saw an empty config where there was no config at all.
  'forms/plugins/cascade-dropdown': OpenApiDocs.raw({
    ...OpenApiModelSchema.modelSchema({ model: CASCADE_DROPDOWN_CONFIG_MODEL }),
    nullable: true,
  }),
} satisfies Record<string, FeatureResponse>
