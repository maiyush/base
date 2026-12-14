import { DatabaseIcon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import React from 'react'
import { toast } from 'sonner'

import {
  DescriptionItem,
  DescriptionList,
} from '#/components/common/description-list'
import { TableCombobox } from '#/components/common/dynamic-table'
import { NumberField, NumberFieldInput } from '#/components/common/number-field'
import {
  PageHeader,
  PageHeaderTitle,
  PageShell,
  PageShellContent,
  PageShellHeader,
} from '#/components/common/page-shell'
import { AccessDenied } from '#/components/common/route-status'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
} from '#/components/ui/progress'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { usePlaneAccess } from '#/hooks/use-plane-access'
import { HTTPErrorCode } from '#/integrations/tanstack-query/http'
import {
  useTestDataEstimateMutation,
  useTestDataGenerateMutation,
} from '#/integrations/tanstack-query/mutations/extensions/core'
import { testDataStatusQueryOptions } from '#/integrations/tanstack-query/queries/extensions/core'
import type {
  TestDataEstimate,
  TestDataJobStatus,
} from '#/integrations/tanstack-query/queries/extensions/core'
import { formatCount } from '#/lib/br-number'
import { detached, settle } from '#/lib/detached'
import { AREA_CAPABILITY } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

const POLL_INTERVAL_MS = 700

/** Cap of the quantity field; what exceeds the budget the server simulates. */
const MAX_QUANTITY = 10_000_000_000_000

const STATUS_LABEL: Record<TestDataJobStatus, () => string> = {
  idle: () => '',
  pending: m.test_data_status_pending,
  processing: m.test_data_status_processing,
  completed: m.import_phase_done,
  failed: m.test_data_status_failed,
}

/** Estimate label/value row: both sides on the same line, dimmed. */
const ESTIMATE_ROW =
  'flex-row justify-between gap-4 text-muted-foreground [&>dd]:text-right [&>dt]:font-normal'

/** The refusal codes that estimating and generating handle the same way. */
const CODE_HANDLERS = {
  TABLE_NOT_FOUND: (): void => {
    toast.error(m.test_data_generate_test_data_table_not_found(), {
      description: m.test_data_generate_test_data_selected_table_not_found(),
    })
  },
  [HTTPErrorCode.EXTENSION_NOT_ACTIVE]: (): void => {
    toast.error(m.test_data_generate_test_data_tool_inactive(), {
      description:
        m.test_data_generate_test_data_test_data_generator_extension_turned(),
    })
  },
}

// React Compiler 1.0 does not compile this component (try with finally in the polling; measured
// with the compiler logger): the manual `useMemo`/`useCallback` stays
// (_standards/frontend.md §9.1).
export default function GenerateTestDataTool(): React.JSX.Element {
  // The tool capability, the same as the route's. CREATE_TABLE had no
  // relation to generating rows in a table that already exists.
  const permission = usePlaneAccess()

  const [selectedTableId, setSelectedTableId] = React.useState<string>('')
  const [quantity, setQuantity] = React.useState<number | null>(100)

  const [status, setStatus] = React.useState<TestDataJobStatus>('idle')
  const [processed, setProcessed] = React.useState<number>(0)
  const [total, setTotal] = React.useState<number>(0)
  const [percentage, setPercentage] = React.useState<number>(0)
  const [error, setError] = React.useState<string | null>(null)

  const [estimate, setEstimate] = React.useState<TestDataEstimate | null>(null)
  const [isEstimating, setIsEstimating] = React.useState<boolean>(false)

  const pollRef = React.useRef<ReturnType<typeof setInterval> | null>(null)

  // The status is an **imperative** read: what triggers it is `setInterval`, and the
  // target is the bar state, not a render. `fetchQuery` is the
  // imperative mode of Query, and the factory keeps the endpoint in the contract.
  const queryClient = useQueryClient()
  // `mutateAsync` is stable; the mutation object changes on every render.
  const { mutateAsync: estimateTestData } = useTestDataEstimateMutation()
  const { mutateAsync: generateTestData } = useTestDataGenerateMutation()

  const stopPolling = React.useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  React.useEffect(() => stopPolling, [stopPolling])

  const isGenerating = status === 'pending' || status === 'processing'

  const startPolling = React.useCallback(
    (jobId: string) => {
      stopPolling()
      // One tick at a time: with 700 ms between them, two ticks could wait for the
      // same response and both handled `completed`; a doubled toast, and
      // state written after stop. `busy` holds the next tick, and the
      // comparison with `pollRef` discards the response of an already stopped polling.
      let busy = false
      // `setInterval` expects a synchronous function: the query goes into an async
      // called with `void`, and the inner `try` holds the failure.
      const interval = setInterval(() => {
        if (busy) return
        busy = true
        void (async (): Promise<void> => {
          try {
            const data = await queryClient.query(
              testDataStatusQueryOptions(jobId),
            )
            if (pollRef.current !== interval) return
            setStatus(data.status)
            setProcessed(data.processed ?? 0)
            setTotal(data.total ?? 0)
            setPercentage(data.percentage ?? 0)
            setError(data.error ?? null)

            if (data.status === 'completed') {
              stopPolling()
              toast.success(
                m.test_data_generate_test_data_generation_completed(),
                {
                  description: m.test_data_generate_test_data_records_generated(
                    { value: formatCount(data.total ?? 0) },
                  ),
                },
              )
            } else if (data.status === 'failed') {
              stopPolling()
              toast.error(m.test_data_generate_test_data_generation_failed(), {
                description:
                  data.error ??
                  m.test_data_generate_test_data_unknown_error_during_generation(),
              })
            }
          } catch (err) {
            if (pollRef.current !== interval) return
            stopPolling()
            setStatus('failed')
            handleApiError(err, {
              context: m.feedback_generate_test_data_error_checking_progress(),
            })
          } finally {
            busy = false
          }
        })()
      }, POLL_INTERVAL_MS)
      pollRef.current = interval
    },
    [stopPolling, queryClient],
  )

  const handleEstimate = React.useCallback(async () => {
    const qty = quantity
    if (!selectedTableId || qty === null || qty < 1 || isEstimating) {
      return
    }

    setIsEstimating(true)
    setEstimate(null)
    try {
      const data = await estimateTestData({
        tableId: selectedTableId,
        quantity: qty,
      })
      setEstimate(data)
    } catch (err) {
      handleApiError(err, {
        context:
          m.feedback_generate_test_data_error_estimating_data_generation(),
        codeHandlers: CODE_HANDLERS,
      })
    } finally {
      setIsEstimating(false)
    }
  }, [quantity, selectedTableId, isEstimating, estimateTestData])

  const handleGenerate = React.useCallback(async () => {
    const qty = quantity
    if (!selectedTableId || qty === null || qty < 1 || isGenerating) {
      return
    }

    setEstimate(null)
    setStatus('pending')
    setProcessed(0)
    setTotal(qty)
    setPercentage(0)
    setError(null)

    try {
      const data = await generateTestData({
        tableId: selectedTableId,
        quantity: qty,
      })
      startPolling(data.jobId)
    } catch (err) {
      setStatus('failed')
      handleApiError(err, {
        context: m.feedback_generate_test_data_error_starting_data_generation(),
        codeHandlers: CODE_HANDLERS,
      })
    }
  }, [quantity, selectedTableId, isGenerating, startPolling, generateTestData])

  return (
    <PageShell data-testid="tool-generate-test-data">
      <PageShellHeader>
        <PageHeader>
          <PageHeaderTitle>
            {m.test_data_generate_test_data_test_data_generator()}
          </PageHeaderTitle>
        </PageHeader>
      </PageShellHeader>

      <PageShellContent className="p-4">
        {permission.isLoading && (
          <div className="flex flex-col gap-4 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        )}
        {!permission.isLoading &&
          !permission.can(AREA_CAPABILITY.USE_TEST_DATA_GENERATOR) && (
            <AccessDenied />
          )}
        {!permission.isLoading &&
          permission.can(AREA_CAPABILITY.USE_TEST_DATA_GENERATOR) && (
            <Card className="max-w-2xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DatabaseIcon className="size-5" />
                  {m.test_data_generate_test_data_test_records_generator()}
                </CardTitle>
                <CardDescription>
                  {m.test_data_generate_test_data_inserts_fake_records_bulk_into()}
                </CardDescription>
              </CardHeader>

              <CardContent>
                <FieldGroup className="max-w-md gap-4">
                  <Field>
                    <FieldLabel htmlFor="generate-test-data-table">
                      {m.test_data_generate_test_data_target_table()}
                    </FieldLabel>
                    <TableCombobox
                      id="generate-test-data-table"
                      value={selectedTableId}
                      onValueChange={(value) => {
                        setSelectedTableId(value)
                        setEstimate(null)
                      }}
                      placeholder={m.test_data_generate_test_data_select_table()}
                      disabled={isGenerating}
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="gen-quantity">
                      {m.test_data_generate_test_data_amount()}
                    </FieldLabel>
                    <NumberField
                      id="gen-quantity"
                      min={1}
                      max={MAX_QUANTITY}
                      value={quantity}
                      onValueChange={(value) => {
                        setQuantity(value)
                        setEstimate(null)
                      }}
                      disabled={isGenerating}
                    >
                      <NumberFieldInput
                        placeholder={m.test_data_generate_test_data_e_g_1000()}
                      />
                    </NumberField>
                  </Field>

                  {estimate && !isGenerating && (
                    <div
                      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
                      data-testid="generate-test-data-estimate"
                    >
                      <p className="font-medium">
                        {m.test_data_generate_test_data_estimate_2()}
                      </p>
                      <DescriptionList className="gap-1 tabular-nums">
                        <DescriptionItem
                          label={m.test_data_generate_test_data_size_per_row()}
                          className={ESTIMATE_ROW}
                        >
                          ~{estimate.rowBytes} B
                        </DescriptionItem>
                        <DescriptionItem
                          label={m.test_data_generate_test_data_actually_inserted()}
                          className={`${ESTIMATE_ROW} [&>dd]:font-medium [&>dd]:text-foreground`}
                        >
                          {formatCount(estimate.realTargetQuantity)} (~
                          {estimate.estimatedRealBytesHuman})
                        </DescriptionItem>
                        <DescriptionItem
                          label={m.test_data_generate_test_data_simulated()}
                          className={ESTIMATE_ROW}
                        >
                          {formatCount(estimate.simulatedQuantity)}
                        </DescriptionItem>
                      </DescriptionList>
                      {estimate.warnings.length > 0 && (
                        <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-4 text-xs">
                          {estimate.warnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end gap-2">
                    {!estimate && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          !selectedTableId || isEstimating || isGenerating
                        }
                        onClick={detached(handleEstimate)}
                        data-testid="estimate-test-data-btn"
                      >
                        {isEstimating && <Spinner data-icon="inline-start" />}
                        <span>
                          {isEstimating &&
                            m.test_data_generate_test_data_estimating()}
                          {!isEstimating &&
                            m.test_data_generate_test_data_estimate()}
                        </span>
                      </Button>
                    )}
                    {estimate && (
                      <Button
                        type="button"
                        disabled={!selectedTableId || isGenerating}
                        onClick={() => settle(handleGenerate())}
                        data-testid="generate-test-data-btn"
                      >
                        {isGenerating && <Spinner data-icon="inline-start" />}
                        <span>
                          {isGenerating &&
                            m.test_data_generate_test_data_generating()}
                          {!isGenerating &&
                            m.test_data_generate_test_data_confirm_generate()}
                        </span>
                      </Button>
                    )}
                  </div>

                  {status !== 'idle' && (
                    <Progress
                      value={Math.min(percentage, 100)}
                      className="gap-2 rounded-md border p-3"
                    >
                      <div className="flex items-center justify-between text-sm">
                        <ProgressLabel
                          data-status={status}
                          className="data-[status=completed]:text-primary data-[status=failed]:text-destructive"
                        >
                          {STATUS_LABEL[status]()}
                        </ProgressLabel>
                        <span className="text-muted-foreground tabular-nums">
                          {percentage}%
                        </span>
                      </div>

                      <ProgressTrack>
                        <ProgressIndicator
                          data-status={status}
                          className="data-[status=failed]:bg-destructive"
                        />
                      </ProgressTrack>

                      <div className="text-muted-foreground flex justify-between text-xs tabular-nums">
                        <span>
                          {m.test_data_generate_test_data_processed({
                            value: formatCount(processed),
                          })}
                        </span>
                        <span>
                          {m.test_data_generate_test_data_total({
                            value: formatCount(total),
                          })}
                        </span>
                      </div>

                      {error && (
                        <Alert variant="destructive">
                          <AlertDescription>{error}</AlertDescription>
                        </Alert>
                      )}
                    </Progress>
                  )}
                </FieldGroup>
              </CardContent>
            </Card>
          )}
      </PageShellContent>
    </PageShell>
  )
}
