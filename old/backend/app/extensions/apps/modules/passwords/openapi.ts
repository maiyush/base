import type { FeatureResponse } from '#core/openapi/types'
import { PASSWORD_CHANNEL_MODEL } from '#extensions/apps/modules/passwords/models/password-channel'
import { PASSWORD_ENTRY_MODEL } from '#extensions/apps/modules/passwords/models/password-entry'

export default {
  'apps/modules/passwords': { model: PASSWORD_CHANNEL_MODEL },
  'apps/modules/passwords/entries': { model: PASSWORD_ENTRY_MODEL },
} satisfies Record<string, FeatureResponse>
