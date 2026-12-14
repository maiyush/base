import { getRouteApi } from '@tanstack/react-router'
import React from 'react'

import { AccessDenied } from '#/components/common/route-status'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { AREA_CAPABILITY } from '#/lib/entity'

import { Mapping } from './-mapping'
import { ProcessForm } from './-process-form'
import { ProcessList } from './-process-list'
import { ROUTE_ID, readSearch } from './-search'
import type { BpmView } from './-search'

const route = getRouteApi(ROUTE_ID)

/** Which screen the query asks for. A table instead of an `if` chain (rule 6). */
const VIEW_BY_KEY = {
  list: ProcessList,
  edit: ProcessForm,
  mapping: Mapping,
} as const satisfies Record<BpmView, () => React.JSX.Element>

/**
 * BPM Modeler: draws a BPMN process in bpmn-js, saves it, and in the mapping
 * creates tables for the user tasks and code in their methods for the
 * service tasks and the gateways.
 */
export default function BpmModelerTool(): React.JSX.Element {
  const { can, isLoading } = usePlaneAccess()
  const raw = route.useSearch()
  const search = readSearch(raw)

  if (isLoading) return <React.Fragment />
  // Mirror of the controller `PermissionMiddleware` (seed + migration 58).
  if (!can(AREA_CAPABILITY.USE_BPM_MODELER)) return <AccessDenied />

  const View = VIEW_BY_KEY[search.view ?? 'list']
  return <View />
}
