import { SparkleIcon } from '@phosphor-icons/react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellFooter,
  PageShellHeader,
} from '#/components/common/page-shell'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { Spinner } from '#/components/ui/spinner'
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useBpmApplyMutation,
  useBpmSuggestMutation,
} from '#/integrations/tanstack-query/mutations/extensions/core'
import type { BpmApplyRow } from '#/integrations/tanstack-query/mutations/extensions/core'
import {
  bpmProcessAnalysisQueryOptions,
  bpmProcessQueryOptions,
} from '#/integrations/tanstack-query/queries/extensions/core'
import type {
  BpmAnalysis,
  BpmElementType,
  BpmMappingRow,
} from '#/integrations/tanstack-query/queries/extensions/core'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

import type { RowDraft } from './-mapping-row'
import { MappingRow, REMOVE } from './-mapping-row'
import { ROUTE_ID, readSearch, toView } from './-search'

const route = getRouteApi(ROUTE_ID)

/** The initial draft of a row: what the record already had, or the default. */
function draftOf(row: BpmMappingRow): RowDraft {
  const config = row.element?.config
  return {
    enabled: row.element?.enabled ?? true,
    tableId: config?.tableId ?? null,
    tableSlug: config?.tableSlug ?? null,
    action: config?.action ?? 'both',
    kind: config?.kind ?? 'email',
    remapTo: null,
    dmnXml: config?.dmnXml ?? null,
    formSchema: config?.formSchema ?? null,
  }
}

function initialDrafts(analysis: BpmAnalysis): Record<string, RowDraft> {
  return Object.fromEntries(
    analysis.rows.map((row) => [row.bpmnId, draftOf(row)]),
  )
}

function serviceConfig(draft: RowDraft): BpmApplyRow['config'] {
  return { kind: draft.kind }
}

/** The config each type sends; the rest of the draft does not travel. A table, not `if`. */
const CONFIG_BY_TYPE = {
  userTask: (draft: RowDraft): BpmApplyRow['config'] => {
    const config: BpmApplyRow['config'] = { action: draft.action }
    if (draft.tableId) config.tableId = draft.tableId
    if (draft.formSchema && !draft.tableId) config.formSchema = draft.formSchema
    return config
  },
  serviceTask: serviceConfig,
  sendTask: serviceConfig,
  businessRuleTask: (draft: RowDraft): BpmApplyRow['config'] => {
    const config: BpmApplyRow['config'] = {}
    if (draft.dmnXml) config.dmnXml = draft.dmnXml
    return config
  },
  exclusiveGateway: (): BpmApplyRow['config'] => ({}),
} as const satisfies Record<
  BpmElementType,
  (draft: RowDraft) => BpmApplyRow['config']
>

/** The draft becomes the row the API expects. */
function toApplyRow(row: BpmMappingRow, draft: RowDraft): BpmApplyRow {
  if (row.state === 'missing') {
    if (draft.remapTo === REMOVE) return { bpmnId: row.bpmnId, remove: true }
    if (draft.remapTo) return { bpmnId: row.bpmnId, remapTo: draft.remapTo }
    // No decision: the row stays registered as it was.
    return { bpmnId: row.bpmnId, enabled: false }
  }

  return {
    bpmnId: row.bpmnId,
    enabled: draft.enabled,
    config: CONFIG_BY_TYPE[row.type](draft),
  }
}

export function Mapping(): React.JSX.Element {
  const search = readSearch(route.useSearch())
  if (!search.process) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{m.bpm_mapping_no_process_focus()}</EmptyTitle>
          <EmptyDescription>
            {m.bpm_mapping_choose_process_list_use_map()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return <MappingLoaded id={search.process} />
}

function MappingLoaded({ id }: { id: string }): React.JSX.Element {
  const { data: process } = useSuspenseQuery(bpmProcessQueryOptions(id))
  const { data: analysis } = useSuspenseQuery(
    bpmProcessAnalysisQueryOptions(id),
  )

  // The draft is born from the analysis; when it changes (after Save) the `key`
  // remounts the form instead of an effect mirroring state. The key is the
  // analysis **content**, and not `dataUpdatedAt`: with the timestamp, every
  // refetch (window focus, expired staleTime) remounted the form and
  // threw away the mapping being edited, even with the same analysis.
  const analysisKey = JSON.stringify(analysis)
  return (
    <MappingForm
      key={analysisKey}
      id={id}
      title={process.title}
      analysis={analysis}
    />
  )
}

function MappingForm({
  id,
  title,
  analysis,
}: {
  id: string
  title: string
  analysis: BpmAnalysis
}): React.JSX.Element {
  const [drafts, setDrafts] = React.useState(() => initialDrafts(analysis))

  const patch = (bpmnId: string, partial: Partial<RowDraft>): void => {
    setDrafts((previous) => {
      // `initialDrafts` creates one draft per analysis row, and `patch` is only
      // called with the `bpmnId` of one of them.
      const current = previous[bpmnId]
      if (!current) return previous
      return { ...previous, [bpmnId]: { ...current, ...partial } }
    })
  }

  const apply = useBpmApplyMutation({
    async onSuccess(result, _variables, _result, { client }) {
      await invalidateResources(client, [['bpm'], ['tables']])
      let description: string = m.bpm_mapping_no_new_tables()
      if (result.createdTables.length > 0) {
        const names = result.createdTables.map((table) => table.name)
        description = m.bpm_mapping_created_tables({ names: names.join(', ') })
      }
      toast.success(m.bpm_mapping_mapping_applied(), { description })
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_mapping_error_applying_mapping(),
      })
    },
  })

  const suggest = useBpmSuggestMutation({
    onSuccess(suggestion) {
      // The suggestion only fills what the AI had an opinion on; the rest of the draft stays.
      setDrafts((previous) => {
        const next = { ...previous }
        for (const row of suggestion.rows) {
          const current = next[row.bpmnId]
          if (!current) continue
          next[row.bpmnId] = {
            ...current,
            enabled: row.enabled ?? current.enabled,
            tableId: row.config?.tableId ?? current.tableId,
            action: row.config?.action ?? current.action,
            kind: row.config?.kind ?? current.kind,
          }
        }
        return next
      })
      toast.success(m.bpm_mapping_suggestion_applied_draft(), {
        description: m.bpm_mapping_review_rows_click_save(),
      })
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_mapping_error_requesting_suggestion(),
      })
    },
  })

  // The table slug of each userTask, as it is in the draft: it is what the
  // service rows show in the "Editar" link.
  const slugByUserTask: Record<string, string | null> = {}
  for (const row of analysis.rows) {
    if (row.type === 'userTask') {
      slugByUserTask[row.bpmnId] = drafts[row.bpmnId]?.tableSlug ?? null
    }
  }

  // A new element can only take over a vanished record; what was already
  // chosen in one row disappears from the others.
  const taken = new Set(
    Object.values(drafts)
      .map((draft) => draft.remapTo)
      .filter((value): value is string => Boolean(value) && value !== REMOVE),
  )

  // The new element chosen to take over a vanished record leaves the list:
  // the re-map row owns it, with the old record's config.
  const visibleRows = analysis.rows.filter((row) => !taken.has(row.bpmnId))

  function onSave(): void {
    apply.mutate({
      _id: id,
      // Every row has a draft since `initialDrafts`; `draftOf` only repeats its
      // initial draft.
      rows: visibleRows.map((row) =>
        toApplyRow(row, drafts[row.bpmnId] ?? draftOf(row)),
      ),
    })
  }

  return (
    <PageShell data-testid="bpm-mapping">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderBack
            nativeButton={false}
            render={
              <Link
                role={undefined}
                {...toView('edit', id)}
              />
            }
          />
          <PageHeaderTitle>{m.bpm_mapping_mapping({ title })}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent>
        {analysis.rows.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{m.bpm_mapping_nothing_map()}</EmptyTitle>
              <EmptyDescription>
                {m.bpm_mapping_diagram_has_no_user_tasks()}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {analysis.rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">{m.common_create()}</TableHead>
                <TableHead>{m.bpm_mapping_diagram_element()}</TableHead>
                <TableHead className="w-48">{m.common_type()}</TableHead>
                <TableHead>{m.bpm_mapping_settings()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleRows.map((row) => (
                <MappingRow
                  key={row.bpmnId}
                  row={row}
                  draft={drafts[row.bpmnId] ?? draftOf(row)}
                  sourceTableSlug={
                    slugByUserTask[row.sourceBpmnId ?? ''] ?? null
                  }
                  unmapped={analysis.unmapped.filter(
                    (candidate) =>
                      !taken.has(candidate.bpmnId) ||
                      drafts[row.bpmnId]?.remapTo === candidate.bpmnId,
                  )}
                  disabled={apply.isPending}
                  onChange={(partial) => patch(row.bpmnId, partial)}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </PageShellContent>

      <PageShellFooter>
        <Link
          {...toView('edit', id)}
          className={buttonVariants({ variant: 'outline' })}
          data-slot="button"
          disabled={apply.isPending}
        >
          {m.bpm_mapping_back_diagram()}
        </Link>
        <Button
          variant="outline"
          data-testid="bpm-mapping-suggest"
          onClick={() => suggest.mutate({ _id: id })}
          disabled={
            apply.isPending || suggest.isPending || analysis.rows.length === 0
          }
        >
          {suggest.isPending && <Spinner data-icon="inline-start" />}
          {!suggest.isPending && <SparkleIcon data-icon="inline-start" />}
          {m.bpm_mapping_suggest_ai()}
        </Button>
        <Button
          data-testid="bpm-mapping-save"
          onClick={onSave}
          disabled={apply.isPending || analysis.rows.length === 0}
        >
          {apply.isPending && <Spinner data-icon="inline-start" />}
          {m.common_save()}
        </Button>
      </PageShellFooter>
    </PageShell>
  )
}
