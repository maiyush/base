import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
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
import { toSelectItems } from '#/lib/combobox-search'
import type { SourceFieldOption } from '#/lib/installation-import'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

/** Select value that means "do not import this value". */
const DROP_VALUE = '__drop__'
/** Select value that means "store the original string as is". */
const KEEP_VALUE = '__keep__'

type ValueMapSheetProps = Merge<
  React.ComponentProps<typeof SheetTrigger>,
  {
    fieldName: string
    sourceOptions: Array<SourceFieldOption>
    targetOptions: Array<SourceFieldOption>
    valueMap: Record<string, string | null>
    onSave: (map: Record<string, string | null>) => void
  }
>

/**
 * Value mapping of a selection field: a **separate screen**, opened
 * from the field row.
 *
 * It exists because option identifiers differ between installations,
 * even when the labels are equal: what the source calls `lg-4b1e7a20` the
 * target calls something else. The automatic pairing already came by label;
 * here the user fixes what did not match.
 *
 * It does not mix with the field mapping on purpose: they are two different
 * decisions, and stacking both in the same table turns the field row
 * into a nested form.
 */
export function ValueMapSheet({
  ref,
  fieldName,
  sourceOptions,
  targetOptions,
  valueMap,
  onSave,
  ...rest
}: ValueMapSheetProps): React.JSX.Element {
  const [draft, setDraft] =
    React.useState<Record<string, string | null>>(valueMap)

  const choose = (sourceId: string, next: string): void => {
    if (next === DROP_VALUE) {
      setDraft((current) => ({ ...current, [sourceId]: null }))
      return
    }

    if (next === KEEP_VALUE) {
      setDraft((current) => ({ ...current, [sourceId]: sourceId }))
      return
    }

    setDraft((current) => ({ ...current, [sourceId]: next }))
  }

  const unmatched = sourceOptions.filter(
    (option) => draft[option.id] === null || draft[option.id] === undefined,
  ).length

  return (
    // The draft is reborn from the saved value on every open, so reopening does not
    // show an abandoned edit.
    <Sheet onOpenChange={(open) => open && setDraft(valueMap)}>
      <SheetTrigger
        {...rest}
        ref={ref}
      />

      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {m.installation_import_value_map_sheet_map_values({ fieldName })}
          </SheetTitle>
          <SheetDescription>
            {m.installation_import_value_map_sheet_option_identifiers_differ()}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="grid auto-rows-min gap-6 px-4">
            {sourceOptions.length > 0 && (
              <FieldGroup className="gap-3">
                {sourceOptions.map((option) => {
                  const mapped = draft[option.id]
                  let selected = DROP_VALUE
                  if (mapped === option.id) selected = KEEP_VALUE
                  else if (mapped) selected = mapped

                  return (
                    <Field
                      key={option.id}
                      className="gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <FieldLabel htmlFor={`value-map-${option.id}`}>
                          {option.label}
                        </FieldLabel>
                        <span className="text-xs text-muted-foreground">
                          {option.id}
                        </span>
                      </div>

                      <Select
                        items={[
                          ...toSelectItems(
                            targetOptions,
                            (target) => target.id,
                            (target) => target.label,
                          ),
                          {
                            value: KEEP_VALUE,
                            label: m.installation_value_keep_original(),
                          },
                          {
                            value: DROP_VALUE,
                            label: m.installation_value_drop(),
                          },
                        ]}
                        value={selected}
                        onValueChange={(next) => choose(option.id, next)}
                      >
                        <SelectTrigger id={`value-map-${option.id}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {targetOptions.map((target) => (
                              <SelectItem
                                key={target.id}
                                value={target.id}
                              >
                                {target.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                          <SelectSeparator />
                          <SelectGroup>
                            <SelectItem value={KEEP_VALUE}>
                              {m.installation_import_value_map_sheet_keep_original_value()}
                            </SelectItem>
                            <SelectItem value={DROP_VALUE}>
                              {m.installation_import_value_map_sheet_do_not_import()}
                            </SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  )
                })}
              </FieldGroup>
            )}

            {sourceOptions.length === 0 && (
              <Empty>
                <EmptyHeader>
                  <EmptyDescription>
                    {m.installation_import_value_map_sheet_field_has_no_options_source()}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </ScrollArea>

        <SheetFooter>
          <div className="flex items-center justify-between gap-2">
            <Badge variant="outline">
              {m.installation_import_value_map_sheet_without_match({
                unmatched,
              })}
            </Badge>

            <div className="flex gap-2">
              <SheetClose render={<Button variant="outline" />}>
                {m.common_cancel()}
              </SheetClose>
              <SheetClose render={<Button onClick={() => onSave(draft)} />}>
                {m.common_save()}
              </SheetClose>
            </div>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
