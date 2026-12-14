import { headerSorter } from '#/lib/document-helpers'
import { isFieldShownInContext } from '#/lib/permission'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { FIELD_TYPE } from './entity'

/**
 * A field that can become a column or a card row in the list views (List,
 * Gallery, Card, Mosaic). HTML_CONTENT is fixed form text, not record
 * data: it became an empty column ("Aviso HTML") in the list.
 *
 * It is the layout rule; the permission (`isFieldVisible`) is applied by the screen.
 */
export function isListLayoutField(field: WorkspaceFieldShowResponse): boolean {
  if (field.type === FIELD_TYPE.HTML_CONTENT) return false
  return !field.trashed
}

export function headerFilter(field: WorkspaceFieldShowResponse): boolean {
  return isListLayoutField(field) && isFieldShownInContext(field, 'list')
}

/**
 * Sorts by the configured order list; whatever is not in it goes to the end.
 *
 * Among those outside the order, the native fields (ID, Criado em, Criador...) go
 * after the user ones: without a configured order they came before "Nome",
 * because the table creates them first.
 */
export function headerSorterNativesLast(order: ReadonlyArray<string>) {
  const byOrder = headerSorter(order)
  // Two outside the order give `Infinity - Infinity` (NaN): it falls to the tiebreak.
  return function (
    a: WorkspaceFieldShowResponse,
    b: WorkspaceFieldShowResponse,
  ): number {
    return (
      byOrder(a, b) || Number(Boolean(a.native)) - Number(Boolean(b.native))
    )
  }
}

/**
 * The context in which the screen draws the field: the same axis as the four tabs of
 * "Gerenciar campos" and the four `fieldOrder*` keys of the table.
 */
export type FieldOrderContext = 'list' | 'form' | 'filter' | 'detail'

const ORDER_KEY_BY_CONTEXT: Record<
  FieldOrderContext,
  'fieldOrderList' | 'fieldOrderForm' | 'fieldOrderFilter' | 'fieldOrderDetail'
> = {
  list: 'fieldOrderList',
  form: 'fieldOrderForm',
  filter: 'fieldOrderFilter',
  detail: 'fieldOrderDetail',
}

/**
 * The order configured for a context, with the `detail` fallback.
 *
 * `detail` falls back to `fieldOrderForm` when nobody dragged anything in the
 * "detalhes" tab: both screens show the same set of fields, and inheriting the
 * form order is better than falling into the raw order of `table.fields`,
 * which is the creation one. The other three have no fallback: their tab is the only
 * source.
 *
 * It is the rule `row-detail-view.tsx` already applied on its own; here it applies to
 * every detail screen.
 */
export function resolveFieldOrder(
  table: Pick<
    WorkspaceTableShowResponse,
    | 'fieldOrderList'
    | 'fieldOrderForm'
    | 'fieldOrderFilter'
    | 'fieldOrderDetail'
  >,
  context: FieldOrderContext,
): Array<string> {
  const order = table[ORDER_KEY_BY_CONTEXT[context]] ?? []
  if (order.length > 0) return order
  if (context === 'detail') return table.fieldOrderForm ?? []
  return []
}

/**
 * The fields in the order the table configured for the context.
 *
 * Copies before sorting: `Array.prototype.sort` is in place, and the list that
 * arrives here is usually filtered `table.fields`; sorting in place scrambles
 * the TanStack Query cache array for everyone.
 *
 * A field outside the order list goes to the end, keeping the relative order
 * among them: a freshly created field shows up last instead of vanishing.
 */
export function sortFieldsFor(
  table: Pick<
    WorkspaceTableShowResponse,
    | 'fieldOrderList'
    | 'fieldOrderForm'
    | 'fieldOrderFilter'
    | 'fieldOrderDetail'
  >,
  context: FieldOrderContext,
  fields: Array<WorkspaceFieldShowResponse>,
): Array<WorkspaceFieldShowResponse> {
  const order = resolveFieldOrder(table, context)
  if (order.length === 0) return fields
  return [...fields].sort(headerSorterNativesLast(order))
}
