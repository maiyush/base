import * as React from 'react'

import { flattenCategoryPaths } from '#/lib/table'
import type { CategoryTreeNode } from '#/lib/table'

import { TableFieldOptionDefaultValue } from './table-field-dropdown-default-value'

type TableFieldCategoryDefaultValueProps = {
  readonly label?: string
  readonly disabled?: boolean
  readonly categories: Array<CategoryTreeNode>
}

export function TableFieldCategoryDefaultValue({
  categories,
  ...props
}: TableFieldCategoryDefaultValueProps): React.JSX.Element {
  const options = flattenCategoryPaths(categories ?? [], ' > ')

  return (
    <TableFieldOptionDefaultValue
      slot="table-field-category-default-value"
      options={options}
      {...props}
    />
  )
}
