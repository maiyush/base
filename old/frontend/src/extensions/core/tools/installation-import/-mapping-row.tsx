import { SlidersHorizontalIcon } from '@phosphor-icons/react'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { TableCell, TableRow } from '#/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { toSelectItems } from '#/lib/combobox-search'
import { FIELD_TYPE } from '#/lib/entity'
import type {
  FieldSuggestion,
  PlanFieldMapping,
  SourceField,
  TargetFieldOption,
} from '#/lib/installation-import'
import { jsonText } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'

import { ValueMapSheet } from './-value-map-sheet'

const ACTION_CREATE = '__create__'
const ACTION_IGNORE = '__ignore__'

/** Types whose value is a list of option ids, the ones that have a value map. */
const OPTION_TYPES: ReadonlyArray<string> = [
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
]

type BadgeTone = {
  label: string
  variant: React.ComponentProps<typeof Badge>['variant']
}

/** Row state, per action. A table instead of an `if` chain. */
const BADGE_BY_ACTION: Record<PlanFieldMapping['action'], BadgeTone> = {
  map: {
    get label(): string {
      return m.installation_mapping_paired()
    },
    variant: 'secondary',
  },
  create: {
    get label(): string {
      return m.installation_mapping_create_field()
    },
    variant: 'outline',
  },
  ignore: {
    get label(): string {
      return m.installation_mapping_ignored()
    },
    variant: 'outline',
  },
}

function formatSample(values: Array<unknown>): string {
  if (values.length === 0) return m.common_not_provided()

  return values
    .slice(0, 3)
    .map((value) => {
      if (value === null) return 'null'
      if (value === undefined) return m.common_not_provided()
      return jsonText(value)
    })
    .map((text) => text.slice(0, 40))
    .join(' · ')
}

type MappingRowProps = {
  field: SourceField
  mapping: PlanFieldMapping
  suggestion: FieldSuggestion | undefined
  sample: Array<unknown>
  targetFields: Array<TargetFieldOption>
  valueMap: Record<string, string | null> | undefined
  onChange: (mapping: PlanFieldMapping) => void
  onValueMapChange: (map: Record<string, string | null>) => void
}

/**
 * A row of the mapping screen.
 *
 * On the left the source field with a **real** value sample: that is what
 * allows deciding by looking at the data, and not only the name. On the right the choice, with the
 * reason attached when the platform rejects the pair.
 */
export function MappingRow({
  field,
  mapping,
  suggestion,
  sample,
  targetFields,
  valueMap,
  onChange,
  onValueMapChange,
}: MappingRowProps): React.JSX.Element {
  const blocked = Boolean(field.unsupported)
  const badge = BADGE_BY_ACTION[mapping.action]

  let value: string = ACTION_IGNORE
  if (mapping.action === 'map') value = mapping.target
  if (mapping.action === 'create') value = ACTION_CREATE

  const handleChange = (next: string): void => {
    if (next === ACTION_IGNORE) {
      onChange({ source: field.slug, action: 'ignore' })
      return
    }

    if (next === ACTION_CREATE) {
      onChange({
        source: field.slug,
        action: 'create',
        as: {
          name: field.name,
          slug: field.slug,
          type: field.type,
          format: field.format,
          multiple: field.multiple,
          required: field.required,
          // A new field is born with the same option ids as the source: there is nothing
          // to translate afterwards.
          dropdown: field.options,
        },
      })
      return
    }

    onChange({ source: field.slug, action: 'map', target: next })
  }

  const target = targetFields.find((entry) => entry.slug === value)

  // The value map only exists when both sides are selection fields: that is where
  // the identifiers differ between installations.
  const showValueMap =
    mapping.action === 'map' &&
    OPTION_TYPES.includes(field.type) &&
    Boolean(target && OPTION_TYPES.includes(target.type)) &&
    Boolean(field.options?.length)

  return (
    <TableRow
      data-blocked={blocked}
      className="data-[blocked=true]:opacity-60"
    >
      <TableCell>
        <div className="font-medium">{field.name}</div>
        <div className="text-xs text-muted-foreground">
          {field.slug} · {field.type}
          {field.required && m.installation_import_mapping_row_required()}
        </div>
        <div className="mt-1 truncate text-xs text-muted-foreground/80">
          {formatSample(sample)}
        </div>
      </TableCell>

      <TableCell className="w-88">
        <div className="flex items-center gap-2">
          <Select
            items={[
              ...toSelectItems(
                targetFields,
                (entry) => entry.slug,
                (entry) => entry.name,
              ),
              {
                value: ACTION_CREATE,
                label: m.installation_mapping_create_field(),
              },
              { value: ACTION_IGNORE, label: m.installation_mapping_ignore() },
            ]}
            value={value}
            onValueChange={handleChange}
            disabled={blocked}
          >
            <SelectTrigger
              className="w-full"
              aria-label={m.installation_import_mapping_row_target_field({
                name: field.name,
              })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {targetFields.map((entry) => (
                  <SelectItem
                    key={entry.slug}
                    value={entry.slug}
                  >
                    {entry.name}
                    <span className="ml-1 text-xs text-muted-foreground">
                      {entry.type}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectSeparator />
              <SelectGroup>
                <SelectItem value={ACTION_CREATE}>
                  {m.installation_import_mapping_row_create_field()}
                </SelectItem>
                <SelectItem value={ACTION_IGNORE}>
                  {m.installation_import_mapping_row_ignore()}
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          {showValueMap && (
            <ValueMapSheet
              fieldName={field.name}
              sourceOptions={field.options ?? []}
              targetOptions={target?.options ?? []}
              valueMap={valueMap ?? {}}
              onSave={onValueMapChange}
              render={
                <Button
                  variant="outline"
                  size="icon"
                  title={m.installation_import_mapping_row_map_values_2()}
                  aria-label={m.installation_import_mapping_row_map_values({
                    name: field.name,
                  })}
                />
              }
            >
              <SlidersHorizontalIcon />
            </ValueMapSheet>
          )}
        </div>
      </TableCell>

      <TableCell className="w-40">
        <Tooltip>
          <TooltipTrigger render={<Badge variant={badge.variant} />}>
            {badge.label}
          </TooltipTrigger>
          {suggestion?.reason && (
            <TooltipContent className="max-w-80">
              {suggestion.reason}
            </TooltipContent>
          )}
        </Tooltip>

        {suggestion &&
          suggestion.confidence > 0 &&
          suggestion.confidence < 1 && (
            <div className="mt-1 text-xs text-muted-foreground">
              {m.installation_import_mapping_row_confidence({
                value: Math.round(suggestion.confidence * 100),
              })}
            </div>
          )}
      </TableCell>
    </TableRow>
  )
}
