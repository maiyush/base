import { ArrowRightIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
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
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { useImportPlanCreateMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { importSourceTablesQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { formatCount } from '#/lib/br-number'
import { toSelectItems } from '#/lib/combobox-search'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

import { useWizard } from './-import-wizard'

/** Select value that means "create a new table at the target". */
const CREATE_NEW = '__create__'

/**
 * Step 2: Tables.
 *
 * Chooses what comes from the source and where it goes. Leaving "Criar tabela nova" is
 * the default: pairing with an existing table is a decision, not a guess.
 */
export function TablesStep(): React.JSX.Element {
  const {
    connection,
    selected,
    targets,
    toggleTable,
    setTarget,
    setPlan,
    goTo,
  } = useWizard('TablesStep')

  const sourceTables = useQuery(
    importSourceTablesQueryOptions(connection?._id ?? ''),
  )

  // ponytail: 100 is the API `perPage` cap (200 came back 422 and the list
  // came empty); paginate when the target has more than 100 tables.
  const targetTables = useQuery(tablesQueryOptions({ perPage: 100 }))

  const build = useImportPlanCreateMutation({
    onSuccess: (plan) => {
      setPlan(plan)
      goTo(2)
    },
    onError: (error) =>
      handleApiError(error, {
        context: m.feedback_tables_step_could_not_build_mapping(),
      }),
  })

  const submit = (): void => {
    if (!connection) return

    build.mutate({
      sourceConnectionId: connection._id,
      tables: selected.map((slug) => ({
        source: slug,
        targetTableId: targets[slug] ?? null,
        scope: 'full',
      })),
    })
  }

  const totalRows = (sourceTables.data ?? [])
    .filter((table) => selected.includes(table.slug))
    .reduce((sum, table) => sum + table.rowCount, 0)

  return (
    <div className="grid gap-4">
      {sourceTables.isLoading && <Skeleton className="h-64 w-full" />}

      {sourceTables.data && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <span className="sr-only">{m.common_import()}</span>
                </TableHead>
                <TableHead>
                  {m.installation_import_tables_step_table_source()}
                </TableHead>
                <TableHead className="w-24 text-right">
                  {m.installation_import_tables_step_fields()}
                </TableHead>
                <TableHead className="w-32 text-right">
                  {m.installation_import_tables_step_records()}
                </TableHead>
                <TableHead className="w-72">
                  {m.installation_import_tables_step_destination()}
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {sourceTables.data.map((table) => {
                const checked = selected.includes(table.slug)

                return (
                  <TableRow key={table.slug}>
                    <TableCell>
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleTable(table.slug)}
                        aria-label={m.installation_import_tables_step_import({
                          name: table.name,
                        })}
                      />
                    </TableCell>

                    <TableCell>
                      <div className="font-medium">{table.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {table.slug}
                      </div>
                    </TableCell>

                    <TableCell className="text-right tabular-nums">
                      {table.fieldCount}
                    </TableCell>

                    <TableCell className="text-right tabular-nums">
                      {formatCount(table.rowCount)}
                    </TableCell>

                    <TableCell>
                      <Select
                        items={toSelectItems(
                          targetTables.data?.data ?? [],
                          (target) => target._id,
                          (target) => target.name,
                          [
                            {
                              value: CREATE_NEW,
                              label: m.installation_tables_create_new(),
                            },
                          ],
                        )}
                        disabled={!checked}
                        value={targets[table.slug] ?? CREATE_NEW}
                        onValueChange={(value) => {
                          if (value === CREATE_NEW) {
                            setTarget(table.slug, null)
                            return
                          }
                          setTarget(table.slug, value)
                        }}
                      >
                        <SelectTrigger
                          className="w-full"
                          aria-label={m.installation_import_tables_step_target({
                            name: table.name,
                          })}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent />
                      </Select>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">
            {m.installation_import_tables_step_tables({
              count: selected.length,
            })}
          </Badge>
          <span>
            {m.installation_import_tables_step_records_source({
              value: formatCount(totalRows),
            })}
          </span>
        </div>

        <Button
          disabled={selected.length === 0 || build.isPending}
          onClick={submit}
        >
          {build.isPending && <Spinner data-icon="inline-start" />}
          {m.installation_import_tables_step_build_mapping()}
          <ArrowRightIcon data-icon="inline-end" />
        </Button>
      </div>

      {build.isPending && (
        <p className="text-xs text-muted-foreground">
          {m.installation_import_tables_step_reading_source_metadata()}
        </p>
      )}
    </div>
  )
}
