import { toast } from 'sonner'

import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useErrorLogResolveMutation } from '#/integrations/tanstack-query/mutations/logger'
import { handleApiError } from '#/lib/handle-api-error'
import { m } from '#/paraglide/messages.js'

/**
 * Marks/reopens an error, invalidates the listing, the counters and the detail, and notifies. The
 * grid and the detail screen did the same; only the grid passes `onViewList`, which
 * puts in the toast the shortcut to the list where the error ended up.
 */
export function useResolveErrorLog(
  onViewList?: (resolved: boolean) => void,
): ReturnType<typeof useErrorLogResolveMutation> {
  return useErrorLogResolveMutation({
    onSuccess: async (_data, variables, _onMutateResult, { client }) => {
      await invalidateResources(client, [['errorLog', variables.id]])

      let action: { label: string; onClick: () => void } | undefined
      if (variables.resolved) {
        if (onViewList) {
          action = {
            label: m.error_logs_use_resolve_error_log_view_resolved(),
            onClick: (): void => onViewList(true),
          }
        }
        toast.success(m.error_logs_use_resolve_error_log_marked_resolved(), {
          description: m.error_logs_use_resolve_error_log_left_open_list(),
          action,
        })
        return
      }
      if (onViewList) {
        action = {
          label: m.error_logs_use_resolve_error_log_view_open(),
          onClick: (): void => onViewList(false),
        }
      }
      toast.success(m.error_logs_use_resolve_error_log_reopened(), { action })
    },
    onError: (error): void => {
      handleApiError(error, {
        context: m.feedback_use_resolve_error_log_could_not_update_error(),
      })
    },
  })
}
