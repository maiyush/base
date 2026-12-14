import { zodResolver } from '@hookform/resolvers/zod'
import { WrenchIcon } from '@phosphor-icons/react'
import { useRouter } from '@tanstack/react-router'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'

import { TableMultiSelect } from '#/components/common/dynamic-table'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { AccessDenied } from '#/components/common/route-status'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldRequiredMark,
  FieldSet,
} from '#/components/ui/field'
import { InputGroup, InputGroupInput } from '#/components/ui/input-group'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { usePermission } from '#/hooks/use-table-permission'
import { HTTPErrorCode } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableCloneMutation } from '#/integrations/tanstack-query/mutations/extensions/core'
import { settle } from '#/lib/detached'
import { AREA_CAPABILITY, TABLE_PERMISSION } from '#/lib/entity'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { handleApiError } from '#/lib/handle-api-error'
import { toggleItem } from '#/lib/selection'
import { screenMessages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { Infer, WorkspaceTableShowResponse } from '@lowcodejs/shared'
import { CloneTableSchemas, z } from '@lowcodejs/shared'

// The input cap follows the validator `tableName()`: typing beyond it
// would be accepting what the resolver rejects.
const PREFIX_MAX_LENGTH = 40

/** The prefix messages, which the screen calls that and not "name". */
const CLONE_TABLE_MESSAGES = screenMessages({
  'name.required': m.clone_table_validation_prefix_required,
  'name.minLength': m.clone_table_validation_prefix_required,
  'name.maxLength': () =>
    m.clone_table_validation_prefix_max({ max: '{{ max }}' }),
  'name.regex': m.clone_table_validation_prefix_regex,
})

const cloneBody = CloneTableSchemas.cloneTable()

/**
 * The Clone Table tool; the body is `CloneTableCreateValidator`. The screen
 * always sends the list (`baseTableIds`), never `baseTableId` alone, so the list
 * is required here, and it holds the data list as it starts (`[]`).
 */
export const TableCloneValidator = z.object({
  baseTableIds: cloneBody.baseTableIds.unwrap(),
  copyDataTableIds: cloneBody.copyDataTableIds.removeDefault(),
  name: cloneBody.name,
})

type CloneValues = Infer<typeof TableCloneValidator>

const CLONE_DEFAULTS: CloneValues = {
  baseTableIds: [],
  copyDataTableIds: [],
  name: '',
}

function CloneTableSkeleton(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-4 p-4">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}

export default function CloneTableTool(): React.JSX.Element {
  const router = useRouter()
  const permission = usePermission()
  // The route requires the tool capability; cloning also creates a table, and
  // CREATE_TABLE still applies. The screen only checked the second.
  const planeAccess = usePlaneAccess()
  const isCheckingAccess = permission.isLoading || planeAccess.isLoading
  const canClone =
    planeAccess.can(AREA_CAPABILITY.USE_CLONE_TABLE) &&
    permission.can(TABLE_PERMISSION.CREATE_TABLE)

  const form = useForm<CloneValues>({
    resolver: zodResolver(TableCloneValidator, {
      error: CLONE_TABLE_MESSAGES.error,
    }),
    defaultValues: CLONE_DEFAULTS,
    // The prefix only complains after the first clone attempt; from then
    // on it revalidates on every keystroke (the default `reValidateMode`).
    mode: 'onSubmit',
  })
  const [models, copyDataTableIds, prefix] = useWatch({
    control: form.control,
    name: ['baseTableIds', 'copyDataTableIds', 'name'],
  })
  // The chosen tables, for the "Transportar dados" labels: the
  // form only keeps the ids, which is what travels.
  const [selectedTables, setSelectedTables] = React.useState<
    Array<WorkspaceTableShowResponse>
  >([])
  const prefixTouchedRef = React.useRef(false)

  const cloneTable = useTableCloneMutation({
    async onSuccess(data, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['tables']])
      const total = data.tables?.length ?? 1
      const title = m.clone_table_success_title({ count: total })
      const description = m.clone_table_success_description({ count: total })
      toast.success(title, { description })

      form.reset(CLONE_DEFAULTS)
      setSelectedTables([])
      prefixTouchedRef.current = false

      if (total === 1) {
        void router.navigate({
          to: '/tables/$slug',
          params: { slug: data.slug },
        })
      }
    },
    onError(error) {
      handleApiError(error, {
        context: m.feedback_clone_table_error_cloning_table(),
        // The `name` 422 is the prefix: it stays below the input, not in a toast.
        onFieldErrors(errors) {
          const message = errors.name
          if (message) {
            form.setError('name', { type: 'server', message })
            return
          }
          toast.error(m.clone_table_error_cloning_table(), {
            description:
              Object.values(errors)[0] ?? m.clone_table_invalid_request(),
          })
        },
        codeHandlers: {
          TABLE_NOT_FOUND: () =>
            toast.error(m.clone_table_template_not_found(), {
              description: m.clone_table_selected_template_table_not_found(),
            }),
          [HTTPErrorCode.EXTENSION_NOT_ACTIVE]: () =>
            toast.error(m.clone_table_tool_inactive(), {
              description: m.clone_table_clone_table_extension_turned_off(),
            }),
          TABLE_ALREADY_EXISTS: (errorData) =>
            toast.error(m.clone_table_name_already_exists(), {
              description: errorData.message,
            }),
        },
      })
    },
  })

  const isCloning = cloneTable.status === 'pending'

  // `isCloning` only disables the button on the next render, and the second click
  // of a double click arrives before: the ref holds the submit (there were two batches).
  const cloningRef = React.useRef(false)

  async function onValid(values: CloneValues): Promise<void> {
    if (isCloning || cloningRef.current) return

    cloningRef.current = true
    try {
      await cloneTable.mutateAsync(values)
    } catch {
      // The refusal already becomes a toast in the mutation onError (codeHandlers); without the
      // catch it escaped onClick as an unhandled error (TOOL-02).
    }
    // Outside `finally`: compiler 1.0 does not compile `try`/`finally`.
    cloningRef.current = false
  }

  const handlePrefixChange = (value: string): void => {
    prefixTouchedRef.current = true
    form.setValue('name', value, {
      shouldValidate: form.formState.isSubmitted,
    })
  }

  const handleModelsChange = (
    value: Array<string>,
    tables?: Array<WorkspaceTableShowResponse>,
  ): void => {
    form.setValue('baseTableIds', value)
    setSelectedTables(tables ?? [])
    form.setValue(
      'copyDataTableIds',
      form
        .getValues('copyDataTableIds')
        .filter((tableId) => value.includes(tableId)),
    )
    if (value.length > 0 && !prefixTouchedRef.current) {
      // The prefix is required (the backend rejects empty) and becomes the start of each
      // clone's name; suggested only while the user has not typed anything.
      form.setValue('name', m.clone_table_prefix_suggestion())
    }
  }

  const toggleCopyData = (tableId: string): void => {
    form.setValue(
      'copyDataTableIds',
      toggleItem(form.getValues('copyDataTableIds'), tableId),
    )
  }

  const prefixError = form.formState.errors.name?.message

  return (
    <PageShell data-testid="tool-clone-table">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>{m.clone_table_clone_table()}</PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        {isCheckingAccess && <CloneTableSkeleton />}
        {!isCheckingAccess && !canClone && <AccessDenied />}
        {!isCheckingAccess && canClone && (
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <WrenchIcon className="size-5" />
                {m.clone_table_clone_table_templates()}
              </CardTitle>
              <CardDescription>
                {m.clone_table_create_one_more_tables_based()}
              </CardDescription>
            </CardHeader>

            <CardContent>
              <FieldGroup className="max-w-md gap-4">
                <Field>
                  <FieldLabel htmlFor="clone-table-models">
                    {m.clone_table_base_templates()} <FieldRequiredMark />
                  </FieldLabel>
                  <TableMultiSelect
                    id="clone-table-models"
                    required
                    value={models}
                    onValueChange={handleModelsChange}
                    placeholder={m.clone_table_select_one_more_templates()}
                    disabled={isCloning}
                  />
                </Field>

                {selectedTables.length > 0 && (
                  <FieldSet>
                    <FieldLegend variant="label">
                      {m.clone_table_carry_data_over()}
                    </FieldLegend>
                    <FieldGroup className="gap-2 rounded-md border p-3">
                      {selectedTables.map((table) => (
                        <Field
                          key={table._id}
                          orientation="horizontal"
                          data-disabled={isCloning}
                        >
                          <Checkbox
                            id={`clone-table-copy-data-${table._id}`}
                            checked={copyDataTableIds.includes(table._id)}
                            onCheckedChange={() => toggleCopyData(table._id)}
                            disabled={isCloning}
                          />
                          <FieldLabel
                            htmlFor={`clone-table-copy-data-${table._id}`}
                            className="min-w-0 flex-1 font-normal"
                          >
                            <span className="truncate">{table.name}</span>
                          </FieldLabel>
                        </Field>
                      ))}
                    </FieldGroup>
                  </FieldSet>
                )}

                <Field data-invalid={Boolean(prefixError)}>
                  <FieldLabel htmlFor="clone-table-prefix">
                    {m.clone_table_clone_prefix()} <FieldRequiredMark />
                  </FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="clone-table-prefix"
                      placeholder={m.clone_table_e_g_clone()}
                      value={prefix}
                      onChange={(e) => handlePrefixChange(e.target.value)}
                      disabled={isCloning}
                      aria-required
                      {...invalidProps(
                        Boolean(prefixError),
                        'clone-table-prefix',
                      )}
                      maxLength={PREFIX_MAX_LENGTH}
                    />
                  </InputGroup>
                  <FieldDescription>
                    {m.clone_table_becomes_start_each_clones_name()}{' '}
                    <code className="font-mono">
                      {prefix.trim() || 'prefixo'}{' '}
                      {selectedTables[0]?.name ?? m.clone_table_template_name()}
                    </code>
                  </FieldDescription>
                  {prefixError && (
                    <FieldError id={errorId('clone-table-prefix')}>
                      {prefixError}
                    </FieldError>
                  )}
                </Field>
              </FieldGroup>
            </CardContent>

            <CardFooter className="justify-end">
              <Button
                type="button"
                disabled={
                  models.length === 0 || prefix.trim().length === 0 || isCloning
                }
                onClick={(event) => settle(form.handleSubmit(onValid)(event))}
                data-testid="tools-clone-btn"
              >
                {isCloning && <Spinner data-icon="inline-start" />}
                <span>
                  {isCloning && m.clone_table_cloning()}
                  {!isCloning && m.clone_table_clone_template()}
                </span>
              </Button>
            </CardFooter>
          </Card>
        )}
      </PageShellContent>
    </PageShell>
  )
}
