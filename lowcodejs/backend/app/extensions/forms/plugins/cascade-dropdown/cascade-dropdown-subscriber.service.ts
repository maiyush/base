import { Service } from 'fastify-decorators'

import { CascadeDropdownConfigRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.repository'
import DomainEventsService from '#services/domain-events/domain-events.service'

@Service()
export default class CascadeDropdownSubscriberService {
  constructor(
    private readonly events: DomainEventsService,
    private readonly config: CascadeDropdownConfigRepository,
  ) {}

  /**
   * Binds the plugin to the core domain events. Called once at boot.
   *
   * Before that, whoever remembered to clean the config was **each use-case that
   * removes a field** — five called `deleteForField` by hand and three forgot.
   * Now the core only announces, and the cleanup is the responsibility of whoever owns the
   * config.
   */
  subscribe(): void {
    this.events.on('field.removed', async (payload) => {
      await this.config.deleteForField({
        tableSlug: payload.tableSlug,
        fieldId: payload.fieldId,
        fieldSlug: payload.fieldSlug,
      })
    })

    // A whole table goes in a single query: walking field by field would cost
    // one query per field to delete the same set.
    this.events.on('table.removed', async (payload) => {
      await this.config.deleteForTable(payload.tableSlug)
    })
  }
}
