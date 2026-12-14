import type { FeatureResponse } from '#core/openapi/types'
import { OpenApiDocs } from '#core/openapi/types'

/**
 * Open contract: the response is assembled from several sources, and not from a single
 * model — that was what the hand-written schemas already said.
 */
export default {
  'apps/plugins/register-ip': OpenApiDocs.passthrough(),
} satisfies Record<string, FeatureResponse>
