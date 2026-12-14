import { Service } from 'fastify-decorators'

import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import DomainEventsService from '#services/domain-events/domain-events.service'

/**
 * The per-environment extension state forgets the table that left.
 *
 * `ExtensionWorkspaceState.tableScope.tableIds` and the `tableSettings` keys
 * keep a `Table` id. Deleting the table (`table/delete`, `table/empty-trash`)
 * did not touch them, and the extensions Workshop kept counting "2 tabelas
 * selecionadas" when one no longer existed — with the dead id coming back on the next
 * scope save.
 */
@Service()
export default class ExtensionTableCleanupService {
  constructor(
    private readonly events: DomainEventsService,
    private readonly extensionWorkspaceStates: ExtensionWorkspaceStateRepository,
  ) {}

  /** Subscribes to `table.removed`. Called once at kernel boot. */
  subscribe(): void {
    this.events.on('table.removed', async (payload) => {
      await this.forgetTable(payload.tableId)
    })
  }

  /**
   * The collection is scoped: the event is published inside the request that
   * deleted the table, so only the state of its environment is touched — which is the
   * only one that can reference that id.
   */
  async forgetTable(tableId: string): Promise<void> {
    await this.extensionWorkspaceStates.forgetTable(tableId)
  }
}
