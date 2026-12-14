import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react'
import { Link, useNavigate } from '@tanstack/react-router'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  ConfirmDialog,
  ConfirmDialogCancel,
  ConfirmDialogConfirm,
  ConfirmDialogDescription,
  ConfirmDialogFooter,
  ConfirmDialogHeader,
  ConfirmDialogTitle,
} from '#/components/common/confirm-dialog'
import {
  PageHeader,
  PageHeaderBack,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellFooter,
  PageShellHeader,
} from '#/components/common/page-shell'
import { AccessDenied } from '#/components/common/route-status'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { usePermission } from '#/hooks/use-table-permission'
import { HTTPError } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import {
  useTableFileImportAnalyzeMutation,
  useTableFileImportCommitMutation,
  useTableFileImportUploadMutation,
} from '#/integrations/tanstack-query/mutations/table'
import { detached } from '#/lib/detached'
import { FILE_IMPORT_STEPS } from '#/lib/entity'
import { applyHTTPErrorToForm, swallowHTTPError } from '#/lib/form-errors'
import { handleApiError } from '#/lib/handle-api-error'
import { FILE_IMPORT_STEP_LABELS } from '#/lib/labels'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceTableImportAnalyzePayload,
  WorkspaceTableImportColumnPayload,
} from '@lowcodejs/shared'

import {
  FileImportProvider,
  stepAt,
  useFileImport,
  useFileImportState,
} from './file-import-context'
import { FileImportSkeleton } from './file-import-skeleton'
import { FileImportStepColumns } from './file-import-step-columns'
import { FileImportStepName } from './file-import-step-name'
import { FileImportStepProgress } from './file-import-step-progress'
import { FileImportStepReview } from './file-import-step-review'
import { FileImportStepUpload } from './file-import-step-upload'
import type { TableFileImportFormValues } from './file-import-values'
import {
  FILE_IMPORT_STEP_FIELDS,
  WorkspaceTableImportValidator,
  columnValuesFromAnalysis,
  firstColumnError,
  firstIncompleteRelation,
  firstStepWithError,
  tableFileImportDefaultValues,
} from './file-import-values'
import { Stepper, StepperStep } from './stepper'

const BACK = { to: '/tables/new' } as const

/** The fields the commit can mark. Also feeds the step jump. */
const COMMIT_FIELDS = ['listName', 'columns'] as const

/**
 * The form column turning into the API payload.
 *
 * The empty `format` is `''` on screen — it is the value of a select without a choice — and the
 * backend enum does not know `''`. The conversion to `null` lives here, at the only
 * point where the value crosses.
 */
function toColumnConfig(
  column: TableFileImportFormValues['columns'][number],
): WorkspaceTableImportColumnPayload {
  return {
    index: column.index,
    name: column.name,
    type: column.type,
    format: column.format || null,
    included: column.included,
    multiple: column.multiple,
    normalizeCase: column.normalizeCase,
    delimiter: column.delimiter,
    options: column.options,
    relation: column.relation,
  }
}

/**
 * Create a table from a spreadsheet, in five steps.
 *
 * The shell is `PageShell`, not `FormShell`: that one ties a single `formId` and
 * a fixed "back" destination, and here "Próximo" is neither a submit nor a route
 * navigation — they are five steps over the **same** form, validated by
 * `form.trigger([...step fields])`.
 */
export function TableFileImport(): React.JSX.Element {
  const state = useFileImportState()

  return (
    <FileImportProvider value={state}>
      <TableFileImportContent />
    </FileImportProvider>
  )
}

function TableFileImportContent(): React.JSX.Element {
  const navigate = useNavigate()
  const permission = usePermission()
  const wizard = useFileImport('TableFileImport')

  const form = useForm<TableFileImportFormValues>({
    resolver: zodResolver(WorkspaceTableImportValidator, {
      error: messages.error,
    }),
    defaultValues: tableFileImportDefaultValues,
    mode: 'onTouched',
  })

  const upload = useTableFileImportUploadMutation({
    onError(error) {
      handleApiError(error, {
        context: m.feedback_file_import_error_uploading_file(),
      })
    },
  })

  const analyze = useTableFileImportAnalyzeMutation({
    onError(error) {
      handleApiError(error, {
        context: m.feedback_file_import_error_analyzing_file(),
      })
    },
  })

  const commit = useTableFileImportCommitMutation({
    async onSuccess(result, _variables, _onMutateResult, { client }) {
      await invalidateResources(client, [['tables']])
      wizard.setJobId(result.jobId)
      wizard.goTo(4)
    },
    onError(error, variables) {
      const applied = applyHTTPErrorToForm({
        form,
        error,
        fields: COMMIT_FIELDS,
        context: m.feedback_file_import_error_starting_import(),
        onRetry: () => commit.mutate(variables),
      })

      // The commit field error arrives with the user on the review, and the marked
      // field lives two steps back. Without this jump the message exists and
      // nobody sees it. `setFocus` is left out on purpose: `columns` is an
      // array, not a registered input.
      if (!applied) return
      const errors = HTTPError.from(error)?.errors
      if (!errors) return

      const step = firstStepWithError(Object.keys(errors))
      if (step !== null) wizard.goTo(step)
    },
  })

  const isBusy =
    upload.status === 'pending' ||
    analyze.status === 'pending' ||
    commit.status === 'pending'

  /** Uploads the file, analyzes it and seeds the form with what the backend inferred. */
  async function startImport(): Promise<void> {
    if (!wizard.file) {
      toast.error(m.tables_file_import_choose_file_before_continuing())
      return
    }

    const session = await upload.mutateAsync({ file: wizard.file })
    wizard.setUpload(session)

    const sheetId = session.sheets[0]?.id ?? null
    form.setValue('sheetId', sheetId)
    form.setValue('headerRowIndex', 0)

    await runAnalysis(session.importId, sheetId, 0, session.delimiter)
    wizard.goTo(1)
  }

  async function runAnalysis(
    importId: string,
    sheetId: string | null,
    headerRowIndex: number,
    delimiter: WorkspaceTableImportAnalyzePayload['delimiter'],
  ): Promise<void> {
    const result = await analyze.mutateAsync({
      importId,
      sheetId,
      headerRowIndex,
      delimiter,
    })

    wizard.setAnalysis(result)
    wizard.setSelectedColumn(result.columns[0]?.index ?? null)

    // The suggested name only comes in while the user has not written theirs: switching
    // sheets must not undo what they typed.
    if (!form.getValues('listName').trim()) {
      form.setValue('listName', result.suggestedName)
    }

    form.setValue('columns', result.columns.map(columnValuesFromAnalysis))
  }

  async function handleReanalyze(): Promise<void> {
    if (!wizard.importId) return

    // The analyze `onError` already showed the toast; without the catch the
    // `mutateAsync` rejection was left loose (pageerror).
    try {
      await runAnalysis(
        wizard.importId,
        form.getValues('sheetId'),
        form.getValues('headerRowIndex'),
        wizard.upload?.delimiter ?? null,
      )
    } catch (error) {
      swallowHTTPError(error)
    }
  }

  /** The "Continuar": the API error already became a toast or a field in `onError`. */
  async function handleContinue(): Promise<void> {
    try {
      await handleNext()
    } catch (error) {
      swallowHTTPError(error)
    }
  }

  async function handleNext(): Promise<void> {
    if (isBusy) return

    if (wizard.step === 0) {
      await startImport()
      return
    }

    const step = stepAt(wizard.step)
    if (!step) return
    const fields = FILE_IMPORT_STEP_FIELDS[step]
    const isValid = await form.trigger([...fields])

    // Failing silently is the worst possible outcome: the button does not respond and
    // the screen does not say why. On step 3 that is the rule, not the exception — only the
    // name and the type of the **open** column are in an `AppField`, so an error on an
    // option, separator or closed column marks nothing.
    if (!isValid) {
      reportInvalidStep()
      return
    }

    if (wizard.step === 2) {
      const incomplete = firstIncompleteRelation(form.getValues('columns'))
      if (incomplete) {
        toast.error(m.tables_file_import_incomplete_relationship(), {
          description: m.tables_file_import_choose_target_field({
            name: incomplete.name,
          }),
        })
        wizard.setSelectedColumn(incomplete.index)
        return
      }
    }

    if (wizard.step === 3) {
      await handleCommit()
      return
    }

    wizard.goTo(wizard.step + 1)
  }

  /** Says what failed, and opens the culprit column when there is one. */
  function reportInvalidStep(): void {
    if (wizard.step !== 2) {
      toast.error(m.tables_file_import_check_highlighted_fields())
      return
    }

    const report = firstColumnError(form.formState.errors)

    if (!report) {
      toast.error(m.tables_file_import_check_highlighted_fields())
      return
    }

    if (report.position !== null) {
      const column = form.getValues(`columns.${report.position}`)
      wizard.setSelectedColumn(column.index)
      toast.error(m.tables_file_import_field({ name: column.name }), {
        description: report.message,
      })
      return
    }

    toast.error(m.tables_file_import_fields_types(), {
      description: report.message,
    })
  }

  async function handleCommit(): Promise<void> {
    if (!wizard.importId) return

    const values = form.getValues()
    const included = values.columns.filter((column) => column.included)

    if (included.length === 0) {
      toast.error(m.tables_file_import_select_least_one_field_import())
      return
    }

    await commit.mutateAsync({
      importId: wizard.importId,
      listName: values.listName,
      sheetId: values.sheetId,
      headerRowIndex: values.headerRowIndex,
      style: values.style,
      columns: included.map(toColumnConfig),
    })
  }

  /** A step reachable by click: only what was already gone through. */
  function isReachable(index: number): boolean {
    // Step 5 is never reachable by click: going back to it without a job would be
    // a still bar, and after the commit there is nowhere to go back to.
    if (index >= 4) return false
    return index <= wizard.step && wizard.step < 4
  }

  const canCreate = !permission.isLoading && permission.can('CREATE_TABLE')

  if (!canCreate) {
    return (
      <PageShell data-testid="file-import-page">
        <PageShellContent>
          {permission.isLoading && <FileImportSkeleton />}
          {!permission.isLoading && <AccessDenied />}
        </PageShellContent>
      </PageShell>
    )
  }

  return (
    <PageShell data-testid="file-import-page">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderBack
            data-testid="file-import-back-btn"
            nativeButton={false}
            render={
              <Link
                role={undefined}
                {...BACK}
              />
            }
          />
          <PageHeaderTitle>
            {m.tables_file_import_create_file()}
          </PageHeaderTitle>
        </PageHeader>

        <Stepper
          current={wizard.step}
          total={FILE_IMPORT_STEPS.length}
          onNavigate={wizard.goTo}
          isReachable={isReachable}
          aria-label={m.tables_file_import_import_progress()}
        >
          {FILE_IMPORT_STEPS.map((step, index) => (
            <StepperStep
              key={step}
              index={index}
              label={FILE_IMPORT_STEP_LABELS[step]()}
            />
          ))}
        </Stepper>
      </PageShellHeader>

      <PageShellContent>
        {isBusy && wizard.step !== 4 && <FileImportSkeleton />}

        {!isBusy && wizard.step === 0 && <FileImportStepUpload />}
        {!isBusy && wizard.step === 1 && (
          <FileImportStepName
            form={form}
            onReanalyze={() => void handleReanalyze()}
          />
        )}
        {!isBusy && wizard.step === 2 && <FileImportStepColumns form={form} />}
        {!isBusy && wizard.step === 3 && <FileImportStepReview form={form} />}
        {wizard.step === 4 && <FileImportStepProgress />}
      </PageShellContent>

      {wizard.step < 4 && (
        <PageShellFooter className="flex items-center justify-between gap-2">
          <FooterBack
            step={wizard.step}
            disabled={isBusy}
            onBack={() => wizard.goTo(wizard.step - 1)}
            onLeave={detached(() => navigate(BACK))}
          />

          <Button
            data-testid="file-import-next-btn"
            disabled={isBusy || (wizard.step === 0 && !wizard.file)}
            onClick={() => void handleContinue()}
          >
            {isBusy && <Spinner data-icon="inline-start" />}
            {wizard.step === 3 && !isBusy && (
              <UploadSimpleIcon data-icon="inline-start" />
            )}
            {wizard.step === 3 && m.common_import()}
            {wizard.step !== 3 && m.tables_file_import_continue()}
            {wizard.step !== 3 && !isBusy && (
              <ArrowRightIcon data-icon="inline-end" />
            )}
          </Button>
        </PageShellFooter>
      )}
    </PageShell>
  )
}

type FooterBackProps = {
  readonly step: number
  readonly disabled: boolean
  readonly onBack: () => void
  readonly onLeave: () => void
}

/**
 * The footer "Voltar".
 *
 * On the first step it leaves the wizard, and then asks for confirmation: the already
 * picked file and the mapping being edited do not survive leaving.
 */
function FooterBack({
  step,
  disabled,
  onBack,
  onLeave,
}: FooterBackProps): React.JSX.Element {
  if (step > 0) {
    return (
      <Button
        variant="outline"
        data-testid="file-import-previous-btn"
        disabled={disabled}
        onClick={onBack}
      >
        <ArrowLeftIcon data-icon="inline-start" />
        {m.common_back()}
      </Button>
    )
  }

  return (
    <ConfirmDialog
      isPending={false}
      onConfirm={(close) => {
        close()
        onLeave()
      }}
      testId="file-import-leave-dialog"
      render={
        <Button
          variant="outline"
          data-testid="file-import-previous-btn"
          disabled={disabled}
        >
          <ArrowLeftIcon data-icon="inline-start" />
          {m.common_back()}
        </Button>
      }
    >
      <ConfirmDialogHeader>
        <ConfirmDialogTitle>
          {m.tables_file_import_leave_import()}
        </ConfirmDialogTitle>
        <ConfirmDialogDescription>
          {m.tables_file_import_chosen_file_discarded()}
        </ConfirmDialogDescription>
      </ConfirmDialogHeader>
      <ConfirmDialogFooter>
        <ConfirmDialogCancel>
          {m.tables_file_import_stay_here()}
        </ConfirmDialogCancel>
        <ConfirmDialogConfirm>
          {m.tables_file_import_sign_out()}
        </ConfirmDialogConfirm>
      </ConfirmDialogFooter>
    </ConfirmDialog>
  )
}
