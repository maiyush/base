import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * "Read-only showcase" net (`backend.md` §7): a public route (`PUBLIC_ROUTE`,
 * `Public` in the `authz-baseline.json` that `authz:check` generates from the code)
 * is `GET`, except for the writes declared here, each with its reason and quota.
 */
const BASELINE = join(process.cwd(), 'app/core/openapi/authz-baseline.json')

const PUBLIC_WRITES: Readonly<Record<string, string>> = {
  'POST /authentication/sign-in': 'entrar; cota por ip e por conta',
  'POST /authentication/sign-up': 'criar conta; cota por ip',
  'POST /authentication/refresh-token': 'renovar a sessao pelo cookie',
  'POST /authentication/recovery/request-code': 'pedir o codigo de recuperacao',
  'POST /authentication/recovery/validate-code': 'validar o codigo',
  'POST /setup/step/admin': 'primeiro admin; exige o segredo de bootstrap',
  'POST /tables/{slug}/rows':
    'formulario publico; a guarda da tabela decide (CREATE_ROW)',
  'PUT /storage/uploads/{uploadId}/parts/{partNumber}':
    'parte de upload multipart; a URL assinada e a credencial',
}

class PublicRoutes {
  static baseline(): Record<string, unknown> {
    const parsed: unknown = JSON.parse(readFileSync(BASELINE, 'utf-8'))
    return Object(parsed)
  }

  static writes(baseline: Record<string, unknown>): string[] {
    return Object.entries(baseline)
      .filter(([key, chain]) => {
        const isPublic = Array.isArray(chain) && chain.includes('Public')
        return isPublic && !key.startsWith('GET ')
      })
      .map(([key]) => key)
      .sort()
  }

  static undeclared(baseline: Record<string, unknown>): string[] {
    return PublicRoutes.writes(baseline).filter(
      (key) => !Object.hasOwn(PUBLIC_WRITES, key),
    )
  }
}

describe('public routes are read-only', () => {
  it('has no public write outside the declared list', () => {
    expect(PublicRoutes.undeclared(PublicRoutes.baseline())).toEqual([])
  })

  it('declares no write that is no longer public', () => {
    const writes = PublicRoutes.writes(PublicRoutes.baseline())

    expect(Object.keys(PUBLIC_WRITES).sort()).toEqual(writes)
  })

  it('refuses a public write that is not declared', () => {
    const baseline = {
      'GET /catalog': ['Public'],
      'DELETE /catalog/{id}': ['Public'],
      'POST /authentication/sign-in': ['Public'],
      'POST /private': ['Authentication'],
    }

    expect(PublicRoutes.undeclared(baseline)).toEqual(['DELETE /catalog/{id}'])
  })
})
