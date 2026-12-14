import type { FeatureResponse } from '#core/openapi/types'
import { BPM_PROCESS_MODEL } from '#extensions/core/tools/bpm-modeler/models/bpm-process'
import { USER_MODEL } from '#models/user'

/**
 * The response is the document itself, with `owner` populated in the
 * reference shape (`_id`, `name`, `email`) the grid shows under "Criado por".
 */
export default {
  'core/tools/bpm-modeler': {
    model: BPM_PROCESS_MODEL,
    relations: { owner: { model: USER_MODEL, pick: ['_id', 'name', 'email'] } },
  },
} satisfies Record<string, FeatureResponse>
