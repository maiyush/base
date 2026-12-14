import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { SelectItemData } from '#/components/ui/select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import type { TableFileImportOption } from './file-import-values'

/** Select value meaning "this spelling stays an option of its own". */
const KEEP_VALUE = '__keep__'
/** Select value meaning "do not create an option for this spelling". */
const DROP_VALUE = '__drop__'

type FileImportMergeSheetProps = Merge<
  React.ComponentProps<typeof SheetTrigger>,
  {
    readonly columnName: string
    readonly options: Array<TableFileImportOption>
    readonly onSave: (options: Array<TableFileImportOption>) => void
  }
>

/**
 * Merge spellings into a single option: a **separate screen**, opened from the step
 * 3 side.
 *
 * It exists because a real spreadsheet comes with "SP", "sp" and "São Paulo" in the same column,
 * and each spelling would become an option. Here the user points one to the other, and
 * both keep resolving to the same option when the cell is imported —
 * that is why `values` is plural.
 *
 * It does not mix with the type panel: they are two different decisions, and stacking
 * them would turn the side into a nested form.
 */
export function FileImportMergeSheet({
  ref,
  columnName,
  options,
  onSave,
  ...rest
}: FileImportMergeSheetProps): React.JSX.Element {
  return (
    <Sheet>
      <SheetTrigger
        {...rest}
        ref={ref}
      />

      <SheetContent className="sm:max-w-lg">
        <FileImportMergeSheetContent
          columnName={columnName}
          options={options}
          onSave={onSave}
        />
      </SheetContent>
    </Sheet>
  )
}

type FileImportMergeSheetContentProps = Pick<
  FileImportMergeSheetProps,
  'columnName' | 'options' | 'onSave'
>

function FileImportMergeSheetContent({
  columnName,
  options,
  onSave,
}: FileImportMergeSheetContentProps): React.JSX.Element {
  // Spelling → label it falls into; `null` = do not import. Born from the options
  // saved on each opening: the content only mounts with the drawer open, so
  // reopening does not show an abandoned edit.
  const [draft, setDraft] = React.useState<Record<string, string | null>>(() =>
    flatten(options),
  )

  // Both sentinels go into `items`, not as `SelectContent` children:
  // it is the `items` prop that resolves the trigger label, and with
  // children the list stops coming from it.
  const targetItems: Array<SelectItemData> = [
    ...options.map((option) => ({ value: option.label, label: option.label })),
    { value: KEEP_VALUE, label: m.import_merge_keep() },
    { value: DROP_VALUE, label: m.import_merge_drop() },
  ]

  const dropped = Object.values(draft).filter(
    (target) => target === null,
  ).length

  return (
    <React.Fragment>
      <SheetHeader>
        <SheetTitle>
          {m.tables_file_import_merge_sheet_merge_values({ columnName })}
        </SheetTitle>
        <SheetDescription>
          {m.tables_file_import_merge_sheet_each_spelling_found_column_became()}
        </SheetDescription>
      </SheetHeader>

      <ScrollArea className="min-h-0 flex-1">
        <FieldGroup className="gap-3 px-4">
          {Object.keys(draft).map((value) => {
            let selected = DROP_VALUE
            const target = draft[value]
            if (target === value) selected = KEEP_VALUE
            else if (target) selected = target

            return (
              <Field key={value}>
                <FieldLabel htmlFor={'file-import-merge-'.concat(value)}>
                  {value}
                </FieldLabel>
                <Select
                  items={targetItems}
                  value={selected}
                  onValueChange={(next) => {
                    setDraft((current) => ({
                      ...current,
                      [value]: resolveTarget(value, next),
                    }))
                  }}
                >
                  <SelectTrigger
                    id={'file-import-merge-'.concat(value)}
                    data-testid={'file-import-merge-select-'.concat(value)}
                  >
                    <SelectValue
                      placeholder={m.tables_file_import_merge_sheet_select_option()}
                    />
                  </SelectTrigger>
                  <SelectContent />
                </Select>
              </Field>
            )
          })}

          {options.length === 0 && (
            <Empty className="p-6">
              <EmptyHeader>
                <EmptyDescription>
                  {m.tables_file_import_merge_sheet_column_has_no_distinct_values()}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </FieldGroup>
      </ScrollArea>

      <SheetFooter>
        <div className="flex items-center justify-between gap-2">
          <Badge variant="outline">
            {m.tables_file_import_merge_sheet_not_imported({ dropped })}
          </Badge>

          <div className="flex gap-2">
            <SheetClose
              render={
                <Button
                  variant="outline"
                  data-testid="file-import-merge-cancel-btn"
                />
              }
            >
              {m.common_cancel()}
            </SheetClose>
            <SheetClose
              render={
                <Button
                  data-testid="file-import-merge-save-btn"
                  onClick={() => onSave(regroup(options, draft))}
                />
              }
            >
              {m.common_save()}
            </SheetClose>
          </div>
        </div>
      </SheetFooter>
    </React.Fragment>
  )
}

/** Each spelling pointing to the label it is in today. */
function flatten(
  options: ReadonlyArray<TableFileImportOption>,
): Record<string, string | null> {
  const map: Record<string, string | null> = {}

  for (const option of options) {
    for (const value of option.values) map[value] = option.label
  }

  return map
}

function resolveTarget(value: string, next: string): string | null {
  if (next === DROP_VALUE) return null
  if (next === KEEP_VALUE) return value
  return next
}

/**
 * The draft back into options.
 *
 * The original order is kept and the options left without any spelling
 * vanish — it is what makes "sending everything to a single option" actually shrink the list,
 * instead of leaving empty entries that would become options without a value.
 */
function regroup(
  options: ReadonlyArray<TableFileImportOption>,
  draft: Readonly<Record<string, string | null>>,
): Array<TableFileImportOption> {
  const byLabel = new Map<string, Array<string>>()

  for (const option of options) byLabel.set(option.label, [])

  for (const [value, target] of Object.entries(draft)) {
    if (target === null) continue
    const bucket = byLabel.get(target)
    if (bucket) bucket.push(value)
  }

  return options
    .map((option) => ({
      label: option.label,
      values: byLabel.get(option.label) ?? [],
    }))
    .filter((option) => option.values.length > 0)
}
