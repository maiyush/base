import {
  BriefcaseIcon,
  BuildingsIcon,
  CurrencyDollarIcon,
  GraduationCapIcon,
  HandshakeIcon,
  HouseLineIcon,
  MegaphoneIcon,
  MonitorIcon,
  PackageIcon,
  ScalesIcon,
  ShoppingCartIcon,
  StethoscopeIcon,
  TruckIcon,
  UsersThreeIcon,
  WrenchIcon,
} from '@phosphor-icons/react'
import type * as React from 'react'

import type { RepositoryApp } from '#/integrations/tanstack-query/queries/extensions/core'
import { apiErrorMessage } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

// The response shape lives in the contract, like any other resource's.
export type {
  RepositoryApp,
  RepositoryInstallResult,
} from '#/integrations/tanstack-query/queries/extensions/core'

/**
 * The icon belongs to the client, not the catalog: a third-party repository must not
 * choose which component this installation renders.
 */
// `Record<string, …>` and not an `as const` literal: the key is the category the
// remote catalog wrote, not a closed union; the map is partial on
// purpose, and the fallback is what resolves it.
export const ICON_BY_CATEGORY: Record<string, React.ElementType | undefined> = {
  Vendas: HandshakeIcon,
  Estoque: PackageIcon,
  Produtividade: BuildingsIcon,
  Financeiro: CurrencyDollarIcon,
  'Cadeia de Suprimentos': PackageIcon,
  'Recursos Humanos': UsersThreeIcon,
  Serviços: BriefcaseIcon,
  Marketing: MegaphoneIcon,
  'TI e Produto': MonitorIcon,
  Logística: TruckIcon,
  Jurídico: ScalesIcon,
  Saúde: StethoscopeIcon,
  Educação: GraduationCapIcon,
  Imobiliário: HouseLineIcon,
  Varejo: ShoppingCartIcon,
  Operações: WrenchIcon,
}

/**
 * The screen shows the reason, not a generic "error": "disabled on this installation"
 * and "repository down" ask the reader for different actions.
 */
export function catalogErrorMessage(error: unknown): string {
  return apiErrorMessage(error, m.feedback_apps_could_not_load_apps_catalog())
}

export function categoriesOf(apps: Array<RepositoryApp>): Array<string> {
  return Array.from(new Set(apps.map((app) => app.category))).sort()
}
