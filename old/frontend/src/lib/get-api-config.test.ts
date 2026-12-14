import { describe, expect, it } from 'vitest'

import { safeForwardedHost } from './get-api-config'

/**
 * The installation public address comes from `SERVER_URL`; without it, from the
 * `x-forwarded-host`/`host` headers, which belong to the **client**. The value becomes
 * `og:url`, a `<meta>` attribute, and with a shared cache in front the
 * response to a forged request serves someone else.
 *
 * The strict form does not solve substitution by a well-formed but wrong host;
 * only `SERVER_URL` solves that. It closes what is injection: leaving the host position.
 */
describe('safeForwardedHost', () => {
  it.each([
    ['dominio simples', 'exemplo.test'],
    ['com porta', 'exemplo.test:8443'],
    ['subdominio', 'app.exemplo.test'],
    ['ip', '127.0.0.1:5173'],
    ['hifen no meio', 'meu-app.exemplo.test'],
  ])('accepts %s', (_caso, host) => {
    expect(safeForwardedHost(host)).toBe(host)
  })

  it.each([
    ['aspas, que fecham o atributo', 'exemplo.test"><script>alert(1)</script>'],
    ['caminho colado', 'exemplo.test/../../etc'],
    ['query colada', 'exemplo.test?next=//mal.test'],
    ['espaco', 'exemplo.test evil.test'],
    ['quebra de linha', 'exemplo.test\nX-Injetado: 1'],
    ['esquema junto', 'https://exemplo.test'],
    ['credencial embutida', 'user:senha@exemplo.test'],
    ['porta fora da faixa', 'exemplo.test:99999'],
    ['ponto duplo', 'exemplo..test'],
    ['vazio', ''],
    ['so espacos', '   '],
  ])('rejects %s', (_caso, host) => {
    expect(safeForwardedHost(host)).toBeNull()
  })

  it('rejects a missing header', () => {
    expect(safeForwardedHost(undefined)).toBeNull()
  })
})
