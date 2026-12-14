import { CaretDownIcon } from '@phosphor-icons/react'
import React from 'react'

import { TreeList } from '#/components/common/tree-editor'
import { Button } from '#/components/ui/button'
import { Field, FieldError } from '#/components/ui/field'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { KitFieldValue } from '#/integrations/react-hook-form/field-value'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { cn } from '#/lib/cn'
import {
  NO_CATEGORIES,
  convertCategoriesToTreeNodes,
  findCategoryLabel,
  resolveFieldLabel,
} from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowCategoryFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

export function TableRowCategoryField({
  field,
  disabled,
}: TableRowCategoryFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<Array<string>>('TableRowCategoryField')
  const [open, setOpen] = React.useState(false)

  const categories = field.category ?? NO_CATEGORIES
  const treeData = convertCategoriesToTreeNodes(categories)

  const selectedIds = KitFieldValue.ids(formField.value)

  function computeSelectedLabel(): string | null {
    const labels = selectedIds
      .map((id) => findCategoryLabel(id, categories))
      .filter(Boolean)
    if (labels.length > 0) {
      return labels.join(', ')
    }
    return null
  }
  const selectedLabel = computeSelectedLabel()

  return (
    <Field
      data-slot="table-row-category-field"
      data-testid="table-row-category"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <Popover
        open={open}
        onOpenChange={setOpen}
      >
        <PopoverTrigger
          render={
            <Button
              data-testid="table-row-category"
              id={formField.name}
              variant="outline"
              disabled={disabled}
              aria-invalid={isInvalid || undefined}
              className={cn(
                // Same look as the neighboring selects: input font on the phone,
                // input padding and the arrow at the end.
                'w-full justify-start px-2.5 text-left text-base font-normal md:text-sm',
                !selectedLabel && 'text-muted-foreground',
              )}
            />
          }
        >
          <span className="min-w-0 flex-1 truncate">
            {selectedLabel ||
              m.rows_field_select_placeholder({
                field: resolveFieldLabel(field, 'form').toLowerCase(),
              })}
          </span>
          <CaretDownIcon
            data-icon="inline-end"
            className="text-muted-foreground"
          />
        </PopoverTrigger>
        <PopoverContent
          className="w-80 p-2"
          align="start"
        >
          {treeData.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">
              {m.rows_table_row_category_field_no_category_registered_field_register()}
            </p>
          )}
          <TreeList
            aria-label={resolveFieldLabel(field, 'form')}
            data={treeData}
            selectedIds={selectedIds}
            onSelectionChange={(ids) => {
              if (field.multiple) {
                formField.onChange(ids)
              } else {
                // Single selection: only the first picked id stays.
                formField.onChange(ids.slice(0, 1))
                // Single selection ends on pick, like a select.
                setOpen(false)
              }

              // The trigger is a Popover button, which never fires the field
              // `onBlur`: in `onTouched` mode the pick did not revalidate and the
              // "e obrigatorio" stayed on screen. Marking as touched revalidates.
              formField.onBlur()
            }}
            multiSelect={field.multiple}
          />
        </PopoverContent>
      </Popover>
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
