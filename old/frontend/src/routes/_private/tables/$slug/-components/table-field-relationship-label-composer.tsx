import { arrayMove } from '@dnd-kit/helpers'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PlusIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { Badge } from '#/components/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbSeparator,
} from '#/components/ui/breadcrumb'
import { Button } from '#/components/ui/button'
import type { SelectItemData } from '#/components/ui/select'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { FIELD_TYPE } from '#/lib/entity'
import { textItems } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'
import type {
  RelationshipLabelPart,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

/** Maximum navigation depth in nested relationships. */
const MAX_DEPTH = 5

/** Types that make no sense as part of a label. */
const EXCLUDED_TYPES = new Set<string>([
  FIELD_TYPE.FIELD_GROUP,
  FIELD_TYPE.REACTION,
  FIELD_TYPE.EVALUATION,
  FIELD_TYPE.FILE,
])

const SEPARATOR_OPTIONS: ReadonlyArray<{
  readonly value: string
  readonly label: string
}> = [
  { value: ' - ', label: '-' },
  { value: ' | ', label: '|' },
  { value: ' / ', label: '/' },
  { value: ' · ', label: '·' },
  { value: ' ', label: '␣' },
  { value: ', ', label: ',' },
]

type TableFieldRelationshipLabelComposerProps = {
  readonly rootTableSlug: string
  readonly parts: Array<RelationshipLabelPart>
  readonly separator: string
  readonly onChange: (
    parts: Array<RelationshipLabelPart>,
    separator: string,
  ) => void
  readonly disabled?: boolean
}

type Step = {
  readonly tableSlug: string
  readonly field: WorkspaceFieldShowResponse | null
}

function isNavigable(field: WorkspaceFieldShowResponse): boolean {
  return (
    field.type === FIELD_TYPE.RELATIONSHIP &&
    Boolean(field.relationship?.table?.slug)
  )
}

function selectableFields(
  fields: Array<WorkspaceFieldShowResponse>,
): Array<WorkspaceFieldShowResponse> {
  return fields.filter(
    (field) =>
      !field.native && !field.trashed && !EXCLUDED_TYPES.has(field.type),
  )
}

/**
 * One navigator level: lists the fields of the `tableSlug` table and lets
 * one be picked. Relationship fields are marked with ">".
 */
function LevelSelect({
  tableSlug,
  selectedSlug,
  onSelect,
  disabled,
}: {
  readonly tableSlug: string
  readonly selectedSlug: string
  readonly onSelect: (field: WorkspaceFieldShowResponse) => void
  readonly disabled?: boolean
}): React.JSX.Element {
  const { data, status } = useQuery(tableQueryOptions(tableSlug))
  const fields = selectableFields(data?.fields ?? [])

  // The '>' marks the field through which the path can go one level deeper.
  const fieldItems: Array<SelectItemData> = fields.map((field) => ({
    value: field.slug,
    label: (
      <React.Fragment>
        {field.name}
        {isNavigable(field) && ' >'}
      </React.Fragment>
    ),
  }))

  return (
    <Select
      items={fieldItems}
      value={selectedSlug || undefined}
      onValueChange={(slug) => {
        const field = fields.find((item) => item.slug === slug)
        if (field) onSelect(field)
      }}
      disabled={disabled || status === 'pending'}
    >
      <SelectTrigger
        aria-label={m.fields_table_field_relationship_label_composer_label_field()}
        className="h-8 min-w-37.5 text-xs"
      >
        <SelectValue
          placeholder={m.fields_table_field_relationship_label_composer_choose()}
        />
      </SelectTrigger>
      <SelectContent />
    </Select>
  )
}

export function TableFieldRelationshipLabelComposer({
  rootTableSlug,
  parts,
  separator,
  onChange,
  disabled,
}: TableFieldRelationshipLabelComposerProps): React.JSX.Element {
  const rootTable = useQuery(tableQueryOptions(rootTableSlug))
  const separatorLabelId = React.useId()
  const [steps, setSteps] = React.useState<Array<Step>>([
    { tableSlug: rootTableSlug, field: null },
  ])

  // Restarts the navigation when the root table changes.
  const [seenRootSlug, setSeenRootSlug] = React.useState(rootTableSlug)
  if (seenRootSlug !== rootTableSlug) {
    setSeenRootSlug(rootTableSlug)
    setSteps([{ tableSlug: rootTableSlug, field: null }])
  }

  const effectiveSeparator = separator || ' - '

  const handleSelectAtLevel = (
    index: number,
    field: WorkspaceFieldShowResponse,
  ): void => {
    const next: Array<Step> = steps.slice(0, index + 1)
    // `index` comes from the `steps` `map`: the step always exists.
    const step = next[index]
    if (!step) return
    next[index] = { ...step, field }

    const nextTableSlug = field.relationship?.table?.slug
    if (isNavigable(field) && nextTableSlug && next.length < MAX_DEPTH) {
      next.push({ tableSlug: nextTableSlug, field: null })
    }
    setSteps(next)
  }

  const selectedFields = steps
    .map((step) => step.field)
    .filter((field): field is WorkspaceFieldShowResponse => field !== null)

  const lastField = selectedFields[selectedFields.length - 1] ?? null
  const currentPath = selectedFields.map((field) => field.slug).join('.')
  const currentLabel = selectedFields.map((field) => field.name).join(' › ')
  const canAdd =
    lastField !== null &&
    !isNavigable(lastField) &&
    currentPath !== '' &&
    !parts.some((part) => part.path === currentPath)

  const handleAdd = (): void => {
    if (!canAdd) return
    onChange(
      [...parts, { path: currentPath, label: currentLabel }],
      effectiveSeparator,
    )
    setSteps([{ tableSlug: rootTableSlug, field: null }])
  }

  const handleRemove = (path: string): void => {
    onChange(
      parts.filter((part) => part.path !== path),
      effectiveSeparator,
    )
  }

  const handleMove = (index: number, direction: -1 | 1): void => {
    const target = index + direction
    if (target < 0 || target >= parts.length) return
    onChange(arrayMove(parts, index, target), effectiveSeparator)
  }

  if (!rootTableSlug) {
    return (
      <p className="text-muted-foreground text-sm">
        {m.fields_table_field_relationship_label_composer_configure_relationship_table()}
      </p>
    )
  }

  return (
    <div
      data-slot="table-field-relationship-label-composer"
      className="flex flex-col gap-3 rounded-md border p-3"
    >
      <div className="flex flex-col gap-1.5">
        <p className="text-muted-foreground text-xs font-medium">
          {m.fields_table_field_relationship_label_composer_add_field_label()}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Breadcrumb
            aria-label={m.fields_table_field_relationship_label_composer_field_path()}
          >
            <BreadcrumbList className="gap-2">
              <BreadcrumbItem>
                <Badge variant="secondary">
                  {rootTable.data?.name ?? rootTableSlug}
                </Badge>
              </BreadcrumbItem>
              {steps.map((step, index) => (
                // The key includes the selected slug to force the Select remount
                // when the level is reset (field -> null). Without it, when going
                // value from 'autor' to undefined the Select becomes uncontrolled and
                // keeps "Autor" on screen, without recreating the subfield select.
                <React.Fragment
                  key={`${index}-${step.tableSlug}-${step.field?.slug ?? '∅'}`}
                >
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <LevelSelect
                      tableSlug={step.tableSlug}
                      selectedSlug={step.field?.slug ?? ''}
                      onSelect={(field) => handleSelectAtLevel(index, field)}
                      disabled={disabled}
                    />
                  </BreadcrumbItem>
                </React.Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-auto h-8"
            disabled={disabled || !canAdd}
            onClick={handleAdd}
          >
            <PlusIcon data-icon="inline-start" />
            {m.common_add()}
          </Button>
        </div>
        {rootTable.status === 'pending' && (
          <Spinner className="size-4 opacity-50" />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-muted-foreground text-xs font-medium">
          {m.fields_table_field_relationship_label_composer_label_template()}
        </p>
        {parts.length === 0 && (
          <p className="text-muted-foreground text-xs italic">
            {m.fields_table_field_relationship_label_composer_no_field_added()}
          </p>
        )}
        {parts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {parts.map((part, index) => (
              <React.Fragment key={part.path}>
                {index > 0 && (
                  <span className="text-muted-foreground text-xs">
                    {effectiveSeparator.trim() || '␣'}
                  </span>
                )}
                <div className="bg-background flex items-center gap-0.5 rounded-md border py-1 pr-1 pl-2 text-xs">
                  <span title={part.path}>{part.label || part.path}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={m.fields_table_field_relationship_label_composer_move_left()}
                    className="size-5 rounded p-0.5"
                    disabled={disabled || index === 0}
                    onClick={() => handleMove(index, -1)}
                  >
                    <ArrowLeftIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={m.fields_table_field_relationship_label_composer_move_right()}
                    className="size-5 rounded p-0.5"
                    disabled={disabled || index === parts.length - 1}
                    onClick={() => handleMove(index, 1)}
                  >
                    <ArrowRightIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={m.common_remove()}
                    className="size-5 rounded p-0.5 text-muted-foreground"
                    disabled={disabled}
                    onClick={() => handleRemove(part.path)}
                  >
                    <XIcon />
                  </Button>
                </div>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <p
          id={separatorLabelId}
          className="text-muted-foreground text-xs font-medium"
        >
          {m.fields_table_field_relationship_label_composer_separator()}
        </p>
        <ToggleGroup
          variant="outline"
          size="sm"
          aria-labelledby={separatorLabelId}
          disabled={disabled}
          value={[effectiveSeparator]}
          onValueChange={(value): void => {
            // Clicking the active separator returns empty: it stays active.
            const [next] = textItems(value)
            if (next !== undefined) onChange(parts, next)
          }}
        >
          {SEPARATOR_OPTIONS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="font-mono"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}
