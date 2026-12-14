import { Service } from 'fastify-decorators'

import { ConditionalFieldsConfigRepository } from '#extensions/forms/plugins/conditional-fields/repositories/conditional-fields-config/conditional-fields-config.repository'
import DomainEventsService from '#services/domain-events/domain-events.service'

// Without this the rule started pointing to a field that does not exist, and
// `update-config` (which refuses a non-existent target) locked the edit screen.
@Service()
export default class ConditionalFieldsSubscriberService {
  constructor(
    private readonly events: DomainEventsService,
    private readonly config: ConditionalFieldsConfigRepository,
  ) {}

  /**
   * Binds the plugin to the core domain events. Called once at boot.
   *
   * Without this the config outlived the field: deleting, trashing or taking a field
   * out of a group did not touch `conditional_fields_configs`, and the rule kept
   * pointing to an id that no longer exists. `update-config` refuses a non-existent
   * target, so the edit screen got stuck on an error the operator
   * had no way of understanding — and in the form the rule simply did not
   * fire, hiding a field nobody asked to hide.
   */
  subscribe(): void {
    this.events.on('field.removed', async (payload) => {
      await this.config.forgetField({
        tableSlug: payload.tableSlug,
        fieldId: payload.fieldId,
      })
    })

    // A whole table goes in a single query: the config is per table, and walking
    // field by field would delete the same document N times.
    this.events.on('table.removed', async (payload) => {
      await this.config.deleteForTable(payload.tableSlug)
    })
  }
}
