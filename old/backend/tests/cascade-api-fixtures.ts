import { TenantScope } from '#core/tenant-scope'
import { resetTableSuite } from '#tests/database-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import { relateTables } from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import type { ProvisionedTable } from '#tests/table-api-fixtures'
import {
  addField,
  addRow,
  NOBODY_FIELD_PERMISSIONS,
  provisionTable,
} from '#tests/table-api-fixtures'

/** Base of the plugin routes. */
export const CASCADE = '/plugins/cascade-dropdown'

/**
 * Estados, Cidades (with `estado`, `estado-oculto` closed to everyone and a `foto`
 * FILE) and Cadastro (`estado`, `cidade` and `cidade-dois`), with Para and Amapa,
 * Belem and Ananindeua in Para and Macapa in Amapa: the PLG-01 environment.
 */
export type Cascade = {
  estados: ProvisionedTable
  cidades: ProvisionedTable
  cadastro: ProvisionedTable
  field: {
    childEstado: string
    childEstadoOculto: string
    foto: string
    parentEstado: string
    cidade: string
    cidadeDois: string
  }
  row: {
    para: string
    amapa: string
    belem: string
    ananindeua: string
    macapa: string
  }
}

/** A clean database, no config and the plugin on. */
export async function resetCascade(): Promise<void> {
  await resetTableSuite({ relationships: true })
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.cascadeDropdownConfigs.collection().deleteMany({})
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })
  await setExtensionEnabled({ extensionId: 'cascade-dropdown' })
}

export async function provisionCascade(cookies: string[]): Promise<Cascade> {
  const estados = await provisionTable(cookies, 'Estados')
  const cidades = await provisionTable(cookies, 'Cidades')
  const registration = await provisionTable(cookies, 'Cadastro')
  const childEstado = await relateTables(cookies, cidades, estados, {
    name: 'Estado',
  })
  const childEstadoOculto = await relateTables(cookies, cidades, estados, {
    name: 'Estado Oculto',
    permissions: NOBODY_FIELD_PERMISSIONS,
  })
  const foto = await addField(cookies, cidades.slug, {
    name: 'Foto',
    type: 'FILE',
  })
  const parentEstado = await relateTables(cookies, registration, estados, {
    name: 'Estado',
  })
  const cidade = await relateTables(cookies, registration, cidades, {
    name: 'Cidade',
  })
  const cidadeDois = await relateTables(cookies, registration, cidades, {
    name: 'Cidade Dois',
  })

  const para = await addRow(cookies, estados.slug, { nome: 'Para' })
  const amapa = await addRow(cookies, estados.slug, { nome: 'Amapa' })
  const city = (name: string, estado: string): Promise<string> =>
    addRow(cookies, cidades.slug, {
      nome: name,
      [childEstado.fieldSlug]: [estado],
      [childEstadoOculto.fieldSlug]: [estado],
    })

  return {
    estados,
    cidades,
    cadastro: registration,
    field: {
      childEstado: childEstado.fieldId,
      childEstadoOculto: childEstadoOculto.fieldId,
      foto: foto._id,
      parentEstado: parentEstado.fieldId,
      cidade: cidade.fieldId,
      cidadeDois: cidadeDois.fieldId,
    },
    row: {
      para,
      amapa,
      belem: await city('Belem', para),
      ananindeua: await city('Ananindeua', para),
      macapa: await city('Macapa', amapa),
    },
  }
}

/** The config PUT body: Cidades as the source, parent `estado`, child `estado`. */
export function cascadeConfig(
  cascade: Cascade,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    sourceTableId: cascade.cidades._id,
    sourceTableSlug: cascade.cidades.slug,
    parentFieldId: cascade.field.parentEstado,
    parentFieldSlug: 'estado',
    childFieldId: cascade.field.childEstado,
    childFieldSlug: 'estado',
    enabled: true,
    ...over,
  }
}

/** `/plugins/cascade-dropdown/tables/:slug/fields/:fieldId/config` */
export function configUrl(
  cascade: Cascade,
  field = cascade.field.cidade,
  slug = cascade.cadastro.slug,
): string {
  return `${CASCADE}/tables/${slug}/fields/${field}/config`
}

/** The option routes, with Cidades as the source and Cadastro as the target. */
export function optionsUrl(
  cascade: Cascade,
  kind: 'parent-options' | 'child-options',
  field = cascade.field.cidade,
  source = cascade.cidades.slug,
): string {
  return `${CASCADE}/source/${source}/target/${cascade.cadastro.slug}/fields/${field}/${kind}`
}
