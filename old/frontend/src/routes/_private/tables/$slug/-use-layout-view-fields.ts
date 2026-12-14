import { useQuery } from '@tanstack/react-query'
import { getRouteApi, useRouter } from '@tanstack/react-router'

import {
  useFieldVisibility,
  useTablePermission,
} from '#/hooks/use-table-permission'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { FIELD_TYPE } from '#/lib/entity'
import {
  headerSorterNativesLast,
  isListLayoutField,
} from '#/lib/layout-pickers'
import { hasFillableFields, resolveLayoutField } from '#/lib/table'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import type { LayoutTableViewProps } from './-components/table-views/view-props'

type LayoutViewFields = {
  readonly visibleHeaders: Array<WorkspaceFieldShowResponse>
  readonly thumbField: WorkspaceFieldShowResponse | undefined
  readonly titleField: WorkspaceFieldShowResponse | undefined
  readonly descField: WorkspaceFieldShowResponse | undefined
}

type LayoutViewRow = {
  readonly slug: string
  readonly table: WorkspaceTableShowResponse | undefined
  readonly canSelect: boolean
  /** Can create and there is a field to fill (without that "+ Registro" disappears). */
  readonly canCreate: boolean
  readonly openRow: (rowId: string) => void
}

/**
 * The visible list fields, in the configured order, and the three layout
 * roles (cover, title, description) of the card views.
 */
export function useLayoutViewFields({
  headers,
  order,
  layoutFields,
}: Pick<
  LayoutTableViewProps,
  'headers' | 'order' | 'layoutFields'
>): LayoutViewFields {
  const { isFieldVisible } = useFieldVisibility()

  const visibleHeaders = headers
    .filter(
      (header) => isFieldVisible(header, 'list') && isListLayoutField(header),
    )
    .sort(headerSorterNativesLast(order))

  return {
    visibleHeaders,
    thumbField: resolveLayoutField(
      visibleHeaders,
      layoutFields,
      'cover',
      FIELD_TYPE.FILE,
    ),
    titleField: resolveLayoutField(
      visibleHeaders,
      layoutFields,
      'title',
      FIELD_TYPE.TEXT_SHORT,
    ),
    descField: resolveLayoutField(
      visibleHeaders,
      layoutFields,
      'description',
      FIELD_TYPE.TEXT_LONG,
    ),
  }
}

const route = getRouteApi('/_private/tables/$slug/')

/**
 * What the paginated views need from the route: the slug, the table, whether the person
 * can select a row or create a record, and opening the record through the card.
 */
export function useLayoutViewRow(): LayoutViewRow {
  const router = useRouter()
  const { slug } = route.useParams()
  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)

  const openRow = (rowId: string): void => {
    void router.navigate({
      to: '/tables/$slug/row/$rowId',
      params: { slug, rowId: rowId },
    })
  }

  return {
    slug,
    table: table.data,
    canSelect: permission.can('UPDATE_ROW'),
    canCreate: permission.can('CREATE_ROW') && hasFillableFields(table.data),
    openRow,
  }
}
