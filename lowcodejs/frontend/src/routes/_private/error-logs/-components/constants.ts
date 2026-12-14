import { m } from '#/paraglide/messages.js'

export const ROUTE_ID = '/_private/error-logs/'

export type StatusOption = {
  readonly id: string
  readonly label: string
}

// Most common HTTP error statuses offered in the filter. 401 is left out on
// purpose (the hook does not record "not authenticated" to avoid noise).
export const STATUS_OPTIONS: ReadonlyArray<StatusOption> = [
  {
    id: '400',
    get label(): string {
      return m.error_logs_status_400()
    },
  },
  {
    id: '403',
    get label(): string {
      return m.error_logs_status_403()
    },
  },
  {
    id: '404',
    get label(): string {
      return m.error_logs_status_404()
    },
  },
  {
    id: '405',
    get label(): string {
      return m.error_logs_status_405()
    },
  },
  {
    id: '409',
    get label(): string {
      return m.error_logs_status_409()
    },
  },
  {
    id: '422',
    get label(): string {
      return m.error_logs_status_422()
    },
  },
  {
    id: '429',
    get label(): string {
      return m.error_logs_status_429()
    },
  },
  {
    id: '500',
    get label(): string {
      return m.error_logs_status_500()
    },
  },
  {
    id: '502',
    get label(): string {
      return m.error_logs_status_502()
    },
  },
  {
    id: '503',
    get label(): string {
      return m.error_logs_status_503()
    },
  },
]
