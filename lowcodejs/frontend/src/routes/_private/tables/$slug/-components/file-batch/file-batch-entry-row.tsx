import { FileIcon, TrashIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'
import type { Control } from 'react-hook-form'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Field, FieldError } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Item, ItemActions, ItemContent, ItemMedia } from '#/components/ui/item'
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from '#/components/ui/progress'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { formatFileSize } from '#/lib/br-number'
import { m } from '#/paraglide/messages.js'

import type { FileBatchFormValues } from './file-batch-values'

/**
 * The title input of a row.
 *
 * Raw `ui/input`, not a `dynamic-table/base/` component: all of them
 * call `useFieldValidation` expecting the context **and** resolve
 * `settingQueryOptions()`, which serves no purpose here.
 */
function EntryTitleInput({
  disabled,
}: {
  readonly disabled: boolean
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string>(
    'FileBatchEntryTitle',
  )

  return (
    <Field data-invalid={isInvalid}>
      <Input
        id={field.name}
        value={field.value ?? ''}
        onChange={(event) => field.onChange(event.target.value)}
        onBlur={field.onBlur}
        disabled={disabled}
        aria-label={m.rows_file_batch_entry_row_record_title()}
        placeholder={m.rows_file_batch_entry_row_record_title()}
      />
      {isInvalid && <FieldError errors={errors} />}
    </Field>
  )
}

export function FileBatchEntryRow({
  index,
  control,
  name,
  size,
  percent,
  error,
  disabled,
  onRemove,
}: {
  readonly index: number
  readonly control: Control<FileBatchFormValues>
  readonly name: string
  readonly size: number
  /** `null` when the file does not need to upload (it came from inside the `.zip`). */
  readonly percent: number | null
  readonly error: string | null
  readonly disabled: boolean
  readonly onRemove: () => void
}): React.JSX.Element {
  return (
    <Item
      role="listitem"
      variant="outline"
    >
      <ItemMedia variant="icon">
        <FileIcon />
      </ItemMedia>

      <ItemContent className="min-w-0 gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-xs text-muted-foreground">{name}</span>
          {size > 0 && (
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatFileSize(size)}
            </span>
          )}
        </div>

        <AppField
          name={`entries.${index}.title`}
          control={control}
        >
          <EntryTitleInput disabled={disabled} />
        </AppField>

        {percent !== null && percent < 100 && !error && (
          <Progress
            value={percent}
            aria-label={m.rows_file_batch_entry_row_uploading({ name })}
          >
            <ProgressTrack className="h-1">
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        )}

        {error && (
          <Alert
            variant="destructive"
            className="px-3 py-2"
          >
            <WarningCircleIcon />
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}
      </ItemContent>

      <ItemActions>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          onClick={onRemove}
          aria-label={m.rows_file_batch_entry_row_remove_batch({ name })}
        >
          <TrashIcon />
        </Button>
      </ItemActions>
    </Item>
  )
}
