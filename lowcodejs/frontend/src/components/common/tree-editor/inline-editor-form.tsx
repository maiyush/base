import { CheckIcon, XIcon } from '@phosphor-icons/react'
import React, { useState } from 'react'

import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { useFocusOnMount } from '#/hooks/use-focus-on-mount'
import { m } from '#/paraglide/messages.js'

type InlineEditFormProps = {
  readonly initialValue: string
  readonly onSave: (value: string) => void
  readonly onCancel: () => void
}

export const InlineEditForm: React.FC<InlineEditFormProps> = ({
  initialValue,
  onSave,
  onCancel,
}) => {
  const focusOnMount = useFocusOnMount<HTMLInputElement>()
  const [value, setValue] = useState(initialValue)

  const handleSave = (): void => {
    if (value.trim()) {
      onSave(value.trim())
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onCancel()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      handleSave()
    }
  }

  return (
    <div
      role="presentation"
      data-slot="inline-editor-form"
      data-testid="tree-inline-editor"
      className="flex items-center gap-1 flex-1"
      onClick={(e) => e.stopPropagation()}
    >
      <Input
        data-testid="tree-inline-editor-input"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="flex-1 h-6 text-xs"
        aria-label={m.kit_inline_editor_form_item_name()}
        ref={focusOnMount}
      />
      <Button
        aria-label={m.common_save()}
        data-testid="tree-inline-editor-save-btn"
        type="button"
        size="icon-xs"
        variant="ghost"
        disabled={!value.trim()}
        onClick={(e) => {
          e.stopPropagation()
          handleSave()
        }}
      >
        <CheckIcon />
      </Button>
      <Button
        aria-label={m.common_cancel()}
        type="button"
        size="icon-xs"
        variant="ghost"
        onClick={(e) => {
          e.stopPropagation()
          onCancel()
        }}
      >
        <XIcon />
      </Button>
    </div>
  )
}
