import { useId } from 'react'

import { TreeEditor } from '#/components/common/tree-editor'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldRequiredMark,
} from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import type { TreeNode } from '#/lib/tree-nodes'

type TableFieldCategoryTreeProps = {
  readonly label: string
  readonly required?: boolean
}

export function TableFieldCategoryTree({
  label,
  required,
}: TableFieldCategoryTreeProps): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<Array<TreeNode>>(
    'TableFieldCategoryTree',
  )
  const labelId = useId()

  return (
    <Field
      data-slot="table-field-category-tree"
      data-testid="table-field-category-tree"
      data-invalid={isInvalid}
    >
      <FieldLabel id={labelId}>
        {label}
        {required && <FieldRequiredMark />}
      </FieldLabel>
      <div
        role="group"
        aria-labelledby={labelId}
      >
        <TreeEditor
          initialData={field.value}
          onChange={(treeData) => {
            field.onChange(treeData)
            field.onBlur()
          }}
          className="group-data-[invalid=true]/field:border-destructive"
        />
      </div>
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}
