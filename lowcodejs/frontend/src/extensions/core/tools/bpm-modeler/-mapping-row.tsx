import {
  ArrowSquareOutIcon,
  PlusIcon,
  TextboxIcon,
  TreeStructureIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { TableCombobox } from '#/components/common/dynamic-table'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { SelectItemData } from '#/components/ui/select'
import { TableCell, TableRow } from '#/components/ui/table'
import {
  BPM_ACTIONS,
  BPM_SERVICE_KINDS,
} from '#/integrations/tanstack-query/queries/extensions/core'
import type {
  BpmAction,
  BpmElementType,
  BpmMappingRow,
  BpmMappingState,
  BpmServiceKind,
} from '#/integrations/tanstack-query/queries/extensions/core'
import { choice } from '#/lib/list-search'
import { m } from '#/paraglide/messages.js'
import type { JsonObject } from '@lowcodejs/shared'

import { DmnDialog } from './-dmn-dialog'
import { FormDesignerDialog } from './-form-designer-dialog'

/** What the user decided for the row; becomes `BpmApplyRow` on Save. */
export type RowDraft = {
  enabled: boolean
  tableId: string | null
  tableSlug: string | null
  action: BpmAction
  kind: BpmServiceKind
  /** Only on `missing` rows: the new element that takes over the record, or `REMOVE`. */
  remapTo: string | null
  /** Only on `businessRuleTask`: the DMN decision edited in the dialog. */
  dmnXml: string | null
  /** Only on a `userTask` without a chosen table: the form-js schema. */
  formSchema: JsonObject | null
}

export const REMOVE = '__remove__'

type BadgeTone = {
  label: () => string
  variant: React.ComponentProps<typeof Badge>['variant']
}

/** Color per state, as the spec asks: changed dark orange, gone red. */
const TONE_BY_STATE = {
  new: { label: m.bpm_mapping_state_new, variant: 'outline' },
  mapped: { label: m.bpm_mapping_state_mapped, variant: 'secondary' },
  changed: { label: m.bpm_mapping_state_changed, variant: 'warning' },
  missing: { label: m.bpm_mapping_state_missing, variant: 'destructive' },
} as const satisfies Record<BpmMappingState, BadgeTone>

const ACTION_LABEL = {
  both: m.bpm_action_both,
  add: m.bpm_action_add,
  edit: m.bpm_action_edit,
} as const satisfies Record<BpmAction, () => string>

const KIND_LABEL = {
  email: m.bpm_service_email,
  notify: m.bpm_service_notify,
  custom: m.bpm_service_custom,
} as const satisfies Record<BpmServiceKind, () => string>

// Base UI resolves the trigger label through the `Select` `items` prop; without
// it the trigger prints the raw value (`both`, `email`).
const ACTION_ITEMS: ReadonlyArray<SelectItemData> = BPM_ACTIONS.map(
  (value) => ({
    value,
    get label(): string {
      return ACTION_LABEL[value]()
    },
  }),
)

const KIND_ITEMS: ReadonlyArray<SelectItemData> = BPM_SERVICE_KINDS.map(
  (value) => ({
    value,
    get label(): string {
      return KIND_LABEL[value]()
    },
  }),
)

const TYPE_LABEL = {
  userTask: m.bpm_type_user_task,
  serviceTask: m.bpm_type_service_task,
  sendTask: m.bpm_type_send_task,
  businessRuleTask: m.bpm_type_business_rule_task,
  exclusiveGateway: m.bpm_type_exclusive_gateway,
} as const satisfies Record<BpmElementType, () => string>

type Props = {
  row: BpmMappingRow
  draft: RowDraft
  /** The table slug of the upstream userTask, already decided on this screen. */
  sourceTableSlug: string | null
  unmapped: Array<{ bpmnId: string; name: string; type: BpmElementType }>
  disabled: boolean
  onChange: (patch: Partial<RowDraft>) => void
}

function MethodLink({ slug }: { slug: string }): React.JSX.Element {
  return (
    // An `<a>` that looks like a button: `Button` with `nativeButton={false}` would put
    // `role="button"` on a navigation.
    <a
      href={`/tables/${encodeURIComponent(slug)}/methods`}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: 'link', size: 'sm' })}
    >
      {m.common_edit()}
      <ArrowSquareOutIcon data-icon="inline-end" />
    </a>
  )
}

/** The method "Editar" link and the notice for those without an upstream userTask. */
function SourceHint({
  row,
  sourceTableSlug,
}: Pick<Props, 'row' | 'sourceTableSlug'>): React.JSX.Element {
  return (
    <React.Fragment>
      {row.element?.methodKey && sourceTableSlug && (
        <MethodLink slug={sourceTableSlug} />
      )}
      {!row.sourceBpmnId && (
        <span className="text-xs text-destructive">
          {m.bpm_mapping_row_no_user_task_before_flow()}
        </span>
      )}
    </React.Fragment>
  )
}

function UserTaskConfig({
  row,
  draft,
  disabled,
  onChange,
}: Pick<Props, 'row' | 'draft' | 'disabled' | 'onChange'>): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-56 flex-1">
        <TableCombobox
          value={draft.tableId ?? ''}
          onValueChange={(id, slug) =>
            onChange({ tableId: id || null, tableSlug: slug ?? null })
          }
        />
      </div>
      <a
        href="/tables/new"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={m.bpm_mapping_row_create_table()}
        title={m.bpm_mapping_row_opens_table_registration_new_tab()}
        className={buttonVariants({ variant: 'outline', size: 'icon' })}
      >
        <PlusIcon />
      </a>
      <Select
        value={draft.action}
        items={ACTION_ITEMS}
        onValueChange={(value) => {
          const action = choice(value, BPM_ACTIONS)
          if (action) onChange({ action })
        }}
        disabled={disabled}
      >
        <SelectTrigger
          className="w-44"
          aria-label={m.bpm_mapping_row_user_action_table()}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent />
      </Select>
      {!draft.tableId && (
        <React.Fragment>
          <FormDesignerDialog
            elementName={row.name || row.bpmnId}
            formSchema={draft.formSchema}
            onSave={(formSchema) => onChange({ formSchema })}
            render={
              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
              >
                <TextboxIcon data-icon="inline-start" />
                {draft.formSchema && m.bpm_mapping_row_edit_form()}
                {!draft.formSchema && m.bpm_mapping_row_form()}
              </Button>
            }
          />
          <span className="text-xs text-muted-foreground">
            {m.bpm_mapping_row_no_table_chosen_new_one()}
          </span>
        </React.Fragment>
      )}
    </div>
  )
}

function ServiceConfig({
  row,
  draft,
  sourceTableSlug,
  disabled,
  onChange,
}: Props): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={draft.kind}
        items={KIND_ITEMS}
        onValueChange={(value) => {
          const kind = choice(value, BPM_SERVICE_KINDS)
          if (kind) onChange({ kind })
        }}
        disabled={disabled}
      >
        <SelectTrigger
          className="w-44"
          aria-label={m.bpm_mapping_row_service_task_type()}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent />
      </Select>
      <SourceHint
        row={row}
        sourceTableSlug={sourceTableSlug}
      />
    </div>
  )
}

function RuleConfig({
  row,
  draft,
  sourceTableSlug,
  onChange,
}: Props): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {row.type === 'businessRuleTask' && (
        <DmnDialog
          elementName={row.name || row.bpmnId}
          dmnXml={draft.dmnXml}
          onSave={(dmnXml) => onChange({ dmnXml })}
          render={
            <Button
              variant="outline"
              size="sm"
            >
              <TreeStructureIcon data-icon="inline-start" />
              {draft.dmnXml && m.bpm_mapping_row_edit_decision()}
              {!draft.dmnXml && m.bpm_mapping_row_decision()}
            </Button>
          }
        />
      )}
      <span className="text-sm text-muted-foreground">
        {m.bpm_mapping_row_condition_method()} <code>beforeSave</code>{' '}
        {m.bpm_mapping_row_source_table()}
      </span>
      <SourceHint
        row={row}
        sourceTableSlug={sourceTableSlug}
      />
    </div>
  )
}

/** The configuration cell per type. A table, not an `if` chain (rule 6). */
const CONFIG_BY_TYPE = {
  userTask: UserTaskConfig,
  serviceTask: ServiceConfig,
  sendTask: ServiceConfig,
  businessRuleTask: RuleConfig,
  exclusiveGateway: RuleConfig,
} as const satisfies Record<BpmElementType, (props: Props) => React.JSX.Element>

export function MappingRow(props: Props): React.JSX.Element {
  const { row, draft, unmapped, disabled, onChange } = props
  const tone = TONE_BY_STATE[row.state]
  const isMissing = row.state === 'missing'
  const Config = CONFIG_BY_TYPE[row.type]

  // New elements that can take over this record, plus the fixed "Remover".
  const remapItems: ReadonlyArray<SelectItemData> = [
    ...unmapped.map((candidate) => ({
      value: candidate.bpmnId,
      label: `${candidate.name || candidate.bpmnId} · ${TYPE_LABEL[candidate.type]()}`,
    })),
    { value: REMOVE, label: m.common_remove(), className: 'text-destructive' },
  ]

  return (
    <TableRow
      data-testid={`bpm-row-${row.bpmnId}`}
      data-mapping-state={row.state}
      className="data-[mapping-state=new]:bg-primary/5 data-[mapping-state=changed]:bg-warning/10 data-[mapping-state=missing]:bg-destructive/5"
    >
      <TableCell className="w-12">
        {!isMissing && (
          <Checkbox
            checked={draft.enabled}
            onCheckedChange={(value) => onChange({ enabled: Boolean(value) })}
            aria-label={m.common_create()}
            disabled={disabled}
          />
        )}
      </TableCell>
      <TableCell>
        {!isMissing && (
          <span className="font-medium">{row.name || row.bpmnId}</span>
        )}
        {isMissing && (
          <Select
            value={draft.remapTo ?? ''}
            items={remapItems}
            onValueChange={(value) => onChange({ remapTo: value || null })}
            disabled={disabled}
          >
            <SelectTrigger
              className="w-64"
              aria-label={m.bpm_mapping_row_select_element()}
            >
              <SelectValue placeholder={m.bpm_mapping_row_select_element()} />
            </SelectTrigger>
            <SelectContent />
          </Select>
        )}
        <div className="text-xs text-muted-foreground">
          {row.bpmnId}
          {isMissing && m.bpm_mapping_row_was({ name: row.name })}
        </div>
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-1">
          <span className="text-sm">{TYPE_LABEL[row.type]()}</span>
          <Badge variant={tone.variant}>{tone.label()}</Badge>
        </div>
      </TableCell>
      <TableCell>{!isMissing && <Config {...props} />}</TableCell>
    </TableRow>
  )
}
