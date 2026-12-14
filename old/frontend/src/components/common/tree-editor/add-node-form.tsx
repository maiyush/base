import { CheckIcon, XIcon } from '@phosphor-icons/react'
import React, { useId, useState } from 'react'

import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { useFocusOnMount } from '#/hooks/use-focus-on-mount'
import { m } from '#/paraglide/messages.js'

export type NodeFormData = {
  readonly id: string
  readonly label: string
  readonly selectable: boolean
}

type AddNodeFormProps = {
  readonly type: 'root' | 'child'
  readonly parentNodeLabel?: string
  readonly onSave: (data: NodeFormData) => void
  readonly onCancel: () => void
  readonly generateId: () => string
}

export const AddNodeForm: React.FC<AddNodeFormProps> = ({
  type,
  parentNodeLabel,
  onSave,
  onCancel,
  generateId,
}) => {
  const focusOnMount = useFocusOnMount<HTMLInputElement>()
  const [label, setLabel] = useState('')
  const [selectable, setSelectable] = useState(true)
  const labelId = useId()
  const selectableId = useId()

  const handleSave = (): void => {
    if (!label.trim()) return
    onSave({
      id: generateId(),
      label: label.trim(),
      selectable,
    })
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSave()
    } else if (e.key === 'Escape') {
      onCancel()
    }
  }

  let formTitle = m.kit_tree_add_in({ parent: parentNodeLabel ?? '' })
  if (type === 'root') {
    formTitle = m.kit_tree_new_item()
  }

  return (
    <div
      data-slot="add-node-form"
      data-testid="tree-add-node-form"
      className="flex flex-col gap-3 rounded-md border bg-muted/20 p-3"
    >
      <div className="text-xs font-medium text-muted-foreground">
        {formTitle}
      </div>

      <FieldGroup className="gap-2">
        <Field>
          <FieldLabel
            htmlFor={labelId}
            className="sr-only"
          >
            {m.kit_add_node_form_item_name_2()}
          </FieldLabel>
          <Input
            id={labelId}
            data-testid="tree-add-node-input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={m.kit_add_node_form_item_name()}
            ref={focusOnMount}
          />
        </Field>

        <Field
          orientation="horizontal"
          className="gap-2"
        >
          <Checkbox
            id={selectableId}
            checked={selectable}
            onCheckedChange={setSelectable}
            className="size-3"
          />
          <FieldLabel
            htmlFor={selectableId}
            className="text-xs cursor-pointer"
          >
            {m.kit_add_node_form_selectable()}
          </FieldLabel>
        </Field>
      </FieldGroup>

      <div className="flex gap-2">
        <Button
          data-testid="tree-add-node-submit-btn"
          type="button"
          onClick={handleSave}
          disabled={!label.trim()}
          size="sm"
          className="flex-1"
        >
          <CheckIcon data-icon="inline-start" />
          {m.common_save()}
        </Button>
        <Button
          type="button"
          onClick={onCancel}
          variant="outline"
          size="sm"
          className="flex-1"
        >
          <XIcon data-icon="inline-start" />
          {m.common_cancel()}
        </Button>
      </div>
    </div>
  )
}
