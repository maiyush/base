import { useQuery } from '@tanstack/react-query'
import React from 'react'

import { TableMultiSelect } from '#/components/common/dynamic-table'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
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
import { Spinner } from '#/components/ui/spinner'
import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { useExtensionConfigureTableScopeMutation } from '#/integrations/tanstack-query/mutations/extension'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import type { DialogHandle } from '#/lib/dialog-handle'
import { keepOpenOnPressIn } from '#/lib/dialog-handle'
import { writeFeedback } from '#/lib/mutation-feedback'
import { m } from '#/paraglide/messages.js'
import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import type {
  AdministratorExtensionShowResponse,
  ExtensionTableScope,
  Merge,
} from '@lowcodejs/shared'

type TableScopeSheetProps = Merge<
  Merge<
    React.ComponentProps<typeof SheetTrigger>,
    {
      readonly extension: AdministratorExtensionShowResponse | null
    }
  >,
  {
    /**
     * Who opens it, when there is no user click. See `createDialogHandle`
     * in `lib/dialog-handle`: a trigger mounted in the same commit does not have
     * `onClick` yet, and the caller `ref.click()` opens nothing.
     */
    readonly handle?: DialogHandle
  }
>

// Listing `perPage` cap: above it there is no way to claim that an id
// outside the response belongs to a deleted table, and the selection stays as it came.
const MAX_CHECKED_IDS = 100
const NO_IDS: ReadonlyArray<string> = []

const SCOPE_OPTIONS = [
  {
    id: 'all',
    get label(): string {
      return m.extensions_scope_all_tables()
    },
  },
  {
    id: 'specific',
    get label(): string {
      return m.extensions_scope_specific_tables()
    },
  },
  {
    id: 'none',
    get label(): string {
      return m.extensions_scope_none_unlink()
    },
  },
] as const satisfies ReadonlyArray<{
  id: ExtensionTableScope['mode']
  label: string
}>

export function TableScopeSheet({
  ref,
  handle,
  extension,
  ...rest
}: TableScopeSheetProps): React.JSX.Element | null {
  const { closeRef, close } = useDismissableDialog()
  // The caller remounts the Sheet on each request (`key` with the nonce), so the
  // state is born from the saved scope, with no effect mirroring the prop.
  const [mode, setMode] = React.useState<ExtensionTableScope['mode']>(
    extension?.tableScope.mode ?? 'none',
  )
  const [pickedTableIds, setTableIds] = React.useState<Array<string>>(
    extension?.tableScope.tableIds ?? [],
  )

  // The saved scope may keep the id of a table already deleted (the backend
  // cleans it on `table.removed`, but old data remains). Checks the ids against the
  // listing and drops the ones that do not come back: the selection and the count start
  // reflecting the tables that exist, and saving does not rewrite the dead id.
  const scopeIds = (extension?.tableScope.tableIds ?? NO_IDS).filter((id) =>
    OBJECT_ID_REGEX.test(id),
  )
  const canCheck = scopeIds.length > 0 && scopeIds.length <= MAX_CHECKED_IDS
  const existing = useQuery({
    ...tablesQueryOptions({
      _ids: scopeIds,
      perPage: Math.max(scopeIds.length, 1),
    }),
    enabled: canCheck,
  })

  // Only what came saved and did not come back leaves; a table picked now stays.
  // Derived during render, with no effect filtering the state
  // (react.dev/learn/you-might-not-need-an-effect).
  const dead = new Set<string>()
  if (extension && canCheck && existing.data && !existing.isPlaceholderData) {
    const alive = new Set(existing.data.data.map((table) => table._id))
    for (const id of extension.tableScope.tableIds) {
      if (!alive.has(id)) dead.add(id)
    }
  }
  const tableIds = pickedTableIds.filter((id) => !dead.has(id))

  const configure = useExtensionConfigureTableScopeMutation(
    writeFeedback(
      queryKeys.extensions.all,
      () => [
        m.feedback_table_scope_sheet_scope_updated(),
        m.feedback_table_scope_sheet_plugin_reconfigured(),
      ],
      m.feedback_table_scope_sheet_error_configuring_scope(),
      close,
    ),
  )

  if (!extension) return null

  const isPending = configure.status === 'pending'
  // `specific` without a table is rejected by the backend (422). The button stays disabled,
  // but with the reason on screen: before it just did nothing, with no request and no
  // error — the case of the scope whose only table had been deleted.
  const needsTable = mode === 'specific' && tableIds.length === 0
  const canSave = !needsTable

  return (
    <Sheet
      handle={handle}
      // The Combobox renders the popup through a Portal, outside SheetContent. Without
      // canceling, clicking an option closes the Sheet by "click outside".
      onOpenChange={keepOpenOnPressIn('[data-slot="combobox-content"]')}
    >
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <SheetTrigger
          {...rest}
          ref={ref}
        />
      )}
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            {m.extensions_table_scope_sheet_scope({ name: extension.name })}
          </SheetTitle>
          <SheetDescription>
            {m.extensions_table_scope_sheet_set_which_tables_plugin_should()}
          </SheetDescription>
        </SheetHeader>

        <FieldGroup className="grid flex-1 auto-rows-min gap-6 px-4">
          <FieldSet>
            <FieldLegend variant="label">
              {m.extensions_table_scope_sheet_mode()}
            </FieldLegend>
            <RadioGroup
              value={mode}
              onValueChange={(next) => {
                // The Base UI value arrives untyped: only a mode passes.
                const option = SCOPE_OPTIONS.find((item) => item.id === next)
                if (option) setMode(option.id)
              }}
              disabled={isPending}
            >
              {SCOPE_OPTIONS.map((option) => (
                <Field
                  key={option.id}
                  orientation="horizontal"
                  data-disabled={isPending}
                >
                  <RadioGroupItem
                    id={`table-scope-mode-${option.id}`}
                    value={option.id}
                  />
                  <FieldLabel
                    htmlFor={`table-scope-mode-${option.id}`}
                    className="font-normal"
                  >
                    {option.label}
                  </FieldLabel>
                </Field>
              ))}
            </RadioGroup>
          </FieldSet>

          {mode === 'specific' && (
            <Field>
              <FieldLabel htmlFor="table-scope-tables">
                {m.extensions_table_scope_sheet_tables()}
              </FieldLabel>
              <TableMultiSelect
                id="table-scope-tables"
                value={tableIds}
                onValueChange={(value) => setTableIds(value)}
                placeholder={m.extensions_table_scope_sheet_select_tables()}
                disabled={isPending}
              />
            </Field>
          )}

          {needsTable && (
            <p
              role="status"
              className="text-sm text-muted-foreground"
              data-testid="extension-scope-save-hint"
            >
              {m.extensions_table_scope_sheet_choose_least_one_table_change()}
            </p>
          )}
        </FieldGroup>

        <SheetFooter>
          <SheetClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="outline"
              />
            }
          >
            {m.common_cancel()}
          </SheetClose>
          <Button
            type="button"
            disabled={!canSave || isPending}
            onClick={() => {
              let scopeTableIds: typeof tableIds = []
              if (mode === 'specific') scopeTableIds = tableIds
              configure.mutate({
                _id: extension._id,
                mode,
                tableIds: scopeTableIds,
              })
            }}
            data-testid="extension-scope-save-btn"
          >
            {isPending && <Spinner data-icon="inline-start" />}
            {m.common_save()}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
