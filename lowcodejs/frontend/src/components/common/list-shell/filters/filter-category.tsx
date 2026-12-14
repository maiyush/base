import React from 'react'

import { TreeList } from '#/components/common/tree-editor'
import { Button } from '#/components/ui/button'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import {
  NO_CATEGORIES,
  convertCategoriesToTreeNodes,
  findCategoryLabel,
  resolveFieldLabel,
} from '#/lib/table'

import { filterPlaceholder } from './filter-values'
import type { FilterListProps } from './filter-values'

export function FilterCategory({
  field,
  value,
  onChange,
}: FilterListProps): React.JSX.Element {
  const categories = field.category ?? NO_CATEGORIES
  // The desktop panel and the mobile Sheet may mount the same field.
  const controlId = React.useId()
  const treeData = convertCategoriesToTreeNodes(categories)

  function computeSelectedLabel(): string | null {
    if (value.length === 0) return null
    const labels = value
      .map((id) => findCategoryLabel(id, categories))
      .filter(Boolean)
    if (labels.length > 0) {
      return labels.join(', ')
    }
    return null
  }
  const selectedLabel = computeSelectedLabel()

  return (
    <Field>
      <FieldLabel htmlFor={controlId}>
        {resolveFieldLabel(field, 'filter')}
      </FieldLabel>
      <Popover>
        <PopoverTrigger
          render={
            <Button
              id={controlId}
              data-testid={`filter-category-${field.slug}`}
              variant="outline"
              data-placeholder={!selectedLabel || undefined}
              className="w-full justify-start text-left font-normal data-placeholder:text-muted-foreground"
            />
          }
        >
          {selectedLabel || filterPlaceholder(field)}
        </PopoverTrigger>
        <PopoverContent
          className="w-80 p-2"
          align="start"
        >
          <TreeList
            aria-label={resolveFieldLabel(field, 'filter')}
            data={treeData}
            selectedIds={value}
            onSelectionChange={onChange}
            multiSelect={field.multiple}
          />
        </PopoverContent>
      </Popover>
    </Field>
  )
}
