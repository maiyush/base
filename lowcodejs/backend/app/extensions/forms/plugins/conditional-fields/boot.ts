import { getInstanceByToken } from 'fastify-decorators'

import ConditionalFieldsSubscriberService from './conditional-fields-subscriber.service'

/**
 * Subscribes to the core domain events (`field.removed`, `table.removed`) to
 * clean the config that references what went away.
 */
export default function boot(): void {
  getInstanceByToken<ConditionalFieldsSubscriberService>(
    ConditionalFieldsSubscriberService,
  ).subscribe()
}
