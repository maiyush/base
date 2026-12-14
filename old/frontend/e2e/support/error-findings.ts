import { asText } from './narrow'

export type Row = {
  flowId: string
  test: string
  project: string
  kind: string
  url: string
  detail: Record<string, unknown>
  expected: boolean
}

export const APP_ORIGINS = [/localhost:5173/, /localhost:3000/, /127\.0\.0\.1/]

export const SESSION_FLOWS = /^(AUTH|SESSION|X-08|MOB-01)/

export const PERMISSION_FLOWS =
  /^(PERM|X-10|TBL-08|USR-06|SET-07|MENU-06|AUTH-09|AUTH-10|AUTH-11|WS-03|CHAT-01)/

/** X-01 rule the event breaks, with the script severity (or null: not a finding). */
export function classify(e: Row): { rule: string; severity: string } | null {
  const d = e.detail
  switch (e.kind) {
    case 'pageerror':
      return { rule: 'pageerror', severity: 'alta' }
    case 'hydration':
      return { rule: 'hidratacao', severity: 'media' }
    case 'console': {
      const text = asText(d.text ?? '')
      if (/Failed to load resource/.test(text)) return null // mirror of the `http`, counted there
      if (d.type === 'warning')
        return { rule: 'console.warning (React)', severity: 'baixa' }
      return { rule: 'console.error nao esperado', severity: 'media' }
    }
    case 'http': {
      const status = Number(d.status ?? 0)
      if (status >= 500)
        return { rule: `http ${status} (5xx sempre achado)`, severity: 'alta' }
      if (status === 401 && !SESSION_FLOWS.test(e.flowId))
        return { rule: '401 fora de fluxo de sessao', severity: 'media' }
      if (status === 403 && !PERMISSION_FLOWS.test(e.flowId))
        return { rule: '403 fora de fluxo de permissao', severity: 'media' }
      if (status === 404 && d.code === 'ROUTE_NOT_FOUND')
        return { rule: '404 de endpoint inexistente', severity: 'alta' }
      return { rule: `http ${status} nao declarado`, severity: 'media' }
    }
    case 'toast-error':
      return { rule: 'toast de erro nao esperado', severity: 'media' }
    case 'error-screen':
      return {
        rule: 'tela de erro fora de fluxo que a espera',
        severity: 'alta',
      }
    case 'requestfailed': {
      const url = asText(d.url ?? '')
      if (!APP_ORIGINS.some((r) => r.test(url)))
        return {
          rule: 'requestfailed de CDN externo (ambiente)',
          severity: 'info',
        }
      return { rule: 'requestfailed de recurso do app', severity: 'media' }
    }
    case 'dup-request':
      return { rule: 'requisicao duplicada (< 1 s)', severity: 'baixa' }
    default:
      return { rule: e.kind, severity: 'baixa' }
  }
}
