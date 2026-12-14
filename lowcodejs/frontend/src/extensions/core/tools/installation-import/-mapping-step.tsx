import {
  FloppyDiskIcon,
  PlayIcon,
  TestTubeIcon,
  WarningIcon,
} from '@phosphor-icons/react'
import { useQueries, useQuery } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  useImportPlanApplyMutation,
  useImportPlanDryRunMutation,
  useImportPlanUpdateMutation,
} from '#/integrations/tanstack-query/mutations/extensions/core'
import { importSourceTableQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { formatCount } from '#/lib/br-number'
import { toSelectItems } from '#/lib/combobox-search'
import { handleApiError } from '#/lib/handle-api-error'
import type {
  PlanFieldMapping,
  PlanTable,
  SourceTable,
  TargetFieldOption,
} from '#/lib/installation-import'
import { m } from '#/paraglide/messages.js'

import { useWizard } from './-import-wizard'
import { MappingRow } from './-mapping-row'

/** Save, simulate and import fail with the same message. */
function onOperationError(error: unknown): void {
  handleApiError(error, {
    context: m.feedback_mapping_step_could_not_complete_operation(),
  })
}

type SummaryProps = {
  planTable: PlanTable
  rowCount: number
}

/**
 * Footer in the requested format: "32 pareados, 5 a criar, 3 ignorados, 12.400
 * registros". It is the summary that answers "what will happen" without scrolling the list.
 */
function MappingSummary({
  planTable,
  rowCount,
}: SummaryProps): React.JSX.Element {
  const counts = planTable.fields.reduce(
    (accumulator, mapping) => {
      accumulator[mapping.action] += 1
      return accumulator
    },
    { map: 0, create: 0, ignore: 0 },
  )

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Badge variant="secondary">
        {m.installation_import_mapping_step_paired({ map: counts.map })}
      </Badge>
      <Badge variant="outline">
        {m.installation_import_mapping_step_create({ create: counts.create })}
      </Badge>
      <Badge variant="outline">
        {m.installation_import_mapping_step_ignored({ ignore: counts.ignore })}
      </Badge>
      <span className="text-muted-foreground">
        {m.installation_import_mapping_step_records({
          value: formatCount(rowCount),
        })}
      </span>
    </div>
  )
}

/**
 * Step 3: Mapping.
 *
 * Dual panel: on the left the source field with a real value sample, on the
 * right the choice. Every change is written to the plan (`PATCH`), because the
 * plan is a persisted document and not screen state.
 */
export function MappingStep(): React.JSX.Element {
  const { connection, plan, setPlan } = useWizard('MappingStep')

  /**
   * Table being edited.
   *
   * The state only keeps the user **choice**; the current table is derived.
   * Keeping the slug directly in `useState` would tie the screen to the plan at mount time:
   * rebuilding the plan in the previous step would leave `active` pointing to a
   * table that no longer exists, and the mapping would render empty with no error.
   */
  const [chosen, setChosen] = React.useState<string | null>(null)

  let active = plan?.tables[0]?.source.slug ?? ''
  if (chosen && plan?.tables.some((entry) => entry.source.slug === chosen)) {
    active = chosen
  }

  const sourceTables = useQueries({
    queries: (plan?.tables ?? []).map((planTable) =>
      importSourceTableQueryOptions(
        connection?._id ?? '',
        planTable.source.slug,
      ),
    ),
  })

  const planTable = plan?.tables.find((entry) => entry.source.slug === active)
  const index = plan?.tables.findIndex((entry) => entry.source.slug === active)

  let sourceTable: SourceTable | undefined = undefined
  if (index !== undefined && index >= 0) sourceTable = sourceTables[index]?.data

  // Target fields: they only exist when the table already exists there. For a table to
  // create, the select offers only "Criar campo" and "Ignorar".
  const targetTableId = planTable?.target.id ?? null

  // Fetches through the list, and not through `tableQueryOptions`: the plan keeps the target
  // table `_id`, and the detail route is by **slug**. Passing the id there
  // would return 404 and the screen would offer only "Criar campo"/"Ignorar", as if the
  // target had no fields at all.
  // ponytail: 100 is the API `perPage` cap (200 came back 422); paginate
  // when the target has more than 100 tables.
  const targetTables = useQuery(tablesQueryOptions({ perPage: 100 }))

  const targetTable = targetTables.data?.data.find(
    (entry) => String(entry._id) === targetTableId,
  )

  const targetFields: Array<TargetFieldOption> = (targetTable?.fields ?? [])
    .filter((field) => !field.native)
    .map((field) => ({
      id: String(field._id),
      name: field.name,
      slug: field.slug,
      type: field.type,
      options:
        field.dropdown?.map((option) => ({
          id: option.id,
          label: option.label,
        })) ?? null,
    }))

  const save = useImportPlanUpdateMutation({
    onSuccess: (updated) => {
      setPlan(updated)
      toast.success(m.installation_import_mapping_step_mapping_saved())
    },
    onError: onOperationError,
  })

  const preview = useImportPlanDryRunMutation({
    onError: onOperationError,
  })

  const start = useImportPlanApplyMutation({
    onSuccess: (job) => {
      toast.success(
        m.installation_import_mapping_step_import_started_job({
          jobId: job.jobId,
        }),
      )
    },
    onError: onOperationError,
  })

  if (!plan) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyDescription>
            {m.installation_import_mapping_step_go_back_previous_step_build()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  /** Applies a row change to the in-memory plan. */
  const patchTables = (
    change: (table: PlanTable) => PlanTable,
  ): Array<PlanTable> => {
    return plan.tables.map((entry) => {
      if (entry.source.slug !== active) return entry
      return change(entry)
    })
  }

  const changeMapping = (mapping: PlanFieldMapping): void => {
    const tables = patchTables((table) => ({
      ...table,
      fields: table.fields.map((entry) => {
        if (entry.source !== mapping.source) return entry
        return mapping
      }),
    }))

    setPlan({ ...plan, tables })
  }

  const changeValueMap = (
    fieldSlug: string,
    map: Record<string, string | null>,
  ): void => {
    const tables = patchTables((table) => ({
      ...table,
      valueMaps: { ...table.valueMaps, [fieldSlug]: map },
    }))

    setPlan({ ...plan, tables })
  }

  const suggestions = plan.suggestions[active] ?? []

  // Simulate and Import read the plan **saved** on the server. The mapping
  // the person edited and has not saved yet was left out: the simulation showed the
  // old plan and the import ran it. Both save first, and only run
  // when the save passes.
  const saveThen = (run: () => void): void => {
    save.mutate(
      { planId: plan._id, body: { tables: plan.tables } },
      { onSuccess: run },
    )
  }
  const isBusy = save.isPending || preview.isPending || start.isPending

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select
          items={toSelectItems(
            plan.tables,
            (entry) => entry.source.slug,
            (entry) => entry.source.slug,
          )}
          value={active}
          onValueChange={setChosen}
        >
          <SelectTrigger
            className="w-72"
            aria-label={m.installation_import_mapping_step_source_table()}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent />
        </Select>

        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={isBusy}
            onClick={() =>
              save.mutate({ planId: plan._id, body: { tables: plan.tables } })
            }
          >
            {save.isPending && <Spinner data-icon="inline-start" />}
            {!save.isPending && <FloppyDiskIcon data-icon="inline-start" />}
            {m.installation_import_mapping_step_save_mapping()}
          </Button>

          <Button
            variant="outline"
            disabled={isBusy}
            onClick={() => saveThen(() => preview.mutate({ planId: plan._id }))}
          >
            {preview.isPending && <Spinner data-icon="inline-start" />}
            {!preview.isPending && <TestTubeIcon data-icon="inline-start" />}
            {m.installation_import_mapping_step_simulate()}
          </Button>

          <Button
            disabled={isBusy}
            onClick={() => saveThen(() => start.mutate({ planId: plan._id }))}
          >
            {start.isPending && <Spinner data-icon="inline-start" />}
            {!start.isPending && <PlayIcon data-icon="inline-start" />}
            {m.common_import()}
          </Button>
        </div>
      </div>

      {preview.data && preview.data.issues.length > 0 && (
        <Alert variant="destructive">
          <WarningIcon />
          <AlertTitle>
            {m.installation_import_mapping_step_plan_has_pending_items()}
          </AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {preview.data.issues.map((issue) => (
                <li key={`${issue.table}.${issue.field}`}>{issue.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {preview.data && preview.data.issues.length === 0 && (
        <Alert>
          <TestTubeIcon />
          <AlertTitle>
            {m.installation_import_mapping_step_simulation_completed_nothing_written()}
          </AlertTitle>
          <AlertDescription>
            {m.installation_import_mapping_step_values_converted_without_loss_warning(
              {
                ok: preview.data.summary.ok,
                warning: preview.data.summary.warning,
                error: preview.data.summary.error,
              },
            )}
          </AlertDescription>
        </Alert>
      )}

      {!sourceTable && <Skeleton className="h-96 w-full" />}

      {sourceTable && planTable && (
        <React.Fragment>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {m.installation_import_mapping_step_field_source()}
                  </TableHead>
                  <TableHead>
                    {m.installation_import_mapping_step_destination()}
                  </TableHead>
                  <TableHead>
                    {m.installation_import_mapping_step_state()}
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {sourceTable.fields.map((field) => {
                  const mapping = planTable.fields.find(
                    (entry) => entry.source === field.slug,
                  )
                  if (!mapping) return null

                  const sample = sourceTable.samples.find(
                    (entry) => entry.slug === field.slug,
                  )

                  return (
                    <MappingRow
                      key={field.slug}
                      field={field}
                      mapping={mapping}
                      suggestion={suggestions.find(
                        (entry) => entry.source === field.slug,
                      )}
                      sample={sample?.values ?? []}
                      targetFields={targetFields}
                      valueMap={planTable.valueMaps?.[field.slug]}
                      onChange={changeMapping}
                      onValueMapChange={(map) =>
                        changeValueMap(field.slug, map)
                      }
                    />
                  )
                })}
              </TableBody>
            </Table>
          </div>

          <MappingSummary
            planTable={planTable}
            rowCount={sourceTable.rowCount}
          />
        </React.Fragment>
      )}
    </div>
  )
}
