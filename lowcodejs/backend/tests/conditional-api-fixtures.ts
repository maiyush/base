import { TenantScope } from '#core/tenant-scope'
import { resetTableSuite } from '#tests/database-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { stores } from '#tests/stores-fixtures'
import type { ProvisionedTable } from '#tests/table-api-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'

/** Base of the plugin routes. */
export const CONDITIONAL = '/plugins/conditional-fields/tables'

/**
 * The PLG-02 table: `tipo` (DROPDOWN pf/pj) controls `cpf`, `cnpj` and
 * `obs`, all TEXT_SHORT.
 */
export type Conditional = {
  table: ProvisionedTable
  field: { tipo: string; cpf: string; cnpj: string; obs: string }
}

/** A clean database, no config and the plugin on. */
export async function resetConditional(): Promise<void> {
  await resetTableSuite()
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.conditionalFieldsConfigs.collection().deleteMany({})
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })
  await setExtensionEnabled({ extensionId: 'conditional-fields' })
}

export async function provisionConditional(
  cookies: string[],
  name = 'Condicional',
): Promise<Conditional> {
  const table = await provisionTable(cookies, name)
  const tipo = await addField(cookies, table.slug, {
    name: 'Tipo',
    type: 'DROPDOWN',
    dropdown: [
      { id: 'pf', label: 'PF' },
      { id: 'pj', label: 'PJ' },
    ],
  })
  const text = async (fieldName: string): Promise<string> =>
    (
      await addField(cookies, table.slug, {
        name: fieldName,
        type: 'TEXT_SHORT',
      })
    )._id

  return {
    table,
    field: {
      tipo: tipo._id,
      cpf: await text('Cpf'),
      cnpj: await text('Cnpj'),
      obs: await text('Obs'),
    },
  }
}

/** PF shows `cpf` and hides `cnpj`; PJ shows `obs`. */
export function conditionalRules(
  conditional: Conditional,
): Array<Record<string, unknown>> {
  return [
    {
      id: 'r1',
      label: 'PF',
      sourceFieldId: conditional.field.tipo,
      sourceFieldSlug: 'tipo',
      sourceValue: 'pf',
      showFieldIds: [conditional.field.cpf],
      hideFieldIds: [conditional.field.cnpj],
    },
    {
      id: 'r2',
      sourceFieldId: conditional.field.tipo,
      sourceFieldSlug: 'tipo',
      sourceValue: 'pj',
      showFieldIds: [conditional.field.obs],
    },
  ]
}
