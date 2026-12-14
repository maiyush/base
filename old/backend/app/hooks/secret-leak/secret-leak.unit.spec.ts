/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'

import type { SecretLeakHookContract } from '#hooks/secret-leak/secret-leak.contract'
import SecretLeakHookService from '#hooks/secret-leak/secret-leak.service'
import { Env } from '#start/env'
import { fromContainer } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

/**
 * The response secret detector.
 *
 * It only knew the bcrypt hash, so API keys and bearer tokens went out through
 * any route without anyone noticing. Both sides are tested: what it
 * needs to catch, and what it must **not** flag — ids, slugs and S3 pre-signed URLs
 * are a legitimate payload, and a false positive throws under `NODE_ENV=test` and
 * brings down the whole e2e suite.
 */
const BCRYPT = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'

// The real graph, through the same production registry (`di-registry`).
const hook = fromContainer<SecretLeakHookContract>(SecretLeakHookService)

/** The hook runs with the real request of `GET /rows/1`. */
async function detect(payload: unknown): Promise<string | null> {
  let detected: string | null = null
  await inRequest({ url: '/rows/1' }, async (request) => {
    try {
      await hook().handle(request, payload)
    } catch (error) {
      if (!(error instanceof Error)) throw error
      detected = error.message
    }
  })
  return detected
}

describe('SecretLeakHookService', () => {
  describe('acusa', () => {
    it('bcrypt hash, as before', async () => {
      const payload = {
        password:
          '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
      }

      expect(await detect(payload)).toContain('hash bcrypt')
    })

    it('OpenAI API key', async () => {
      const payload = {
        setting: { LLM_API_KEY: 'sk-proj-4hT2kQ9wZmB7xLpR3vNcA8dEfGhJ' },
      }

      expect(await detect(payload)).toContain('chave de API')
    })

    it('token JWT', async () => {
      const payload = {
        accessToken:
          'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2OGIwMDAwMDAwMDAwMCJ9.KJ3nQx7ZpL2mR8vTbYcW4dHgFsE1aUoI',
      }

      expect(await detect(payload)).toContain('token JWT')
    })

    it('bearer token echoed in the body', async () => {
      const payload = {
        headers: { authorization: 'Bearer 4hT2kQ9wZmB7xLpR3vNcA8dEfGhJ' },
      }

      expect(await detect(payload)).toContain('token portador')
    })

    it('hash argon2', async () => {
      const payload = {
        password:
          '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$RdescudvJCsgt3ub+b+dWRWJTmaaJObG',
      }

      expect(await detect(payload)).toContain('hash argon2')
    })

    it('a database URL with a credential', async () => {
      const payload = {
        error: 'falhou em mongodb://lowcodejs:s3nh4-forte@mongo:27017/app',
      }

      expect(await detect(payload)).toContain('URL com credencial')
    })

    it('PEM private key', async () => {
      const payload = { key: '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg' }

      expect(await detect(payload)).toContain('chave privada')
    })

    it('a credential encrypted at rest (SMTP password, storage key)', async () => {
      const payload = {
        EMAIL_PROVIDER_PASSWORD:
          'enc:v2:3q2+7w8AAAAAAAAA:1B2M2Y8AsgTpgAmY7PhCfg==:c2VncmVkbw==',
      }

      expect(await detect(payload)).toContain('segredo cifrado')
    })

    it('the bootstrap secret of the server itself', async () => {
      const payload = { debug: `segredo=${Env.SETUP_BOOTSTRAP_SECRET}` }

      expect(await detect(payload)).toContain('segredo do servidor')
    })

    it('a secret below the old depth (6)', async () => {
      const payload = {
        a: {
          b: { c: { d: { e: { f: { g: { h: { password: BCRYPT } } } } } } },
        },
      }

      expect(await detect(payload)).toContain('hash bcrypt')
    })

    it('a secret nested in a list, pointing to the path', async () => {
      const payload = {
        data: [{ name: 'ok' }, { token: 'xoxb-2345678901-AbCdEfGhIjKl' }],
      }

      expect(await detect(payload)).toContain('data[1].token')
    })
  })

  describe('deixa passar', () => {
    it('an S3 pre-signed URL, with credential and signature inside', async () => {
      const payload = {
        url: 'https://s3.amazonaws.com/bucket/arquivo.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20260827%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Signature=a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f809',
      }

      expect(await detect(payload)).toBeNull()
    })

    it('a database URL without a credential and a regular link with @', async () => {
      const payload = {
        database: 'mongodb://mongo:27017/app',
        link: 'https://exemplo.com/@usuario/perfil',
      }

      expect(await detect(payload)).toBeNull()
    })

    it('id, long slug and plain text', async () => {
      const payload = {
        _id: '68b0000000000000000000ff',
        slug: 'sk-relatorio-de-vendas-consolidado-2026',
        description: 'Bearer de responsabilidade e o titular do documento',
      }

      expect(await detect(payload)).toBeNull()
    })
  })

  /**
   * `preSerialization` does not run when the handler sends a string, Buffer or
   * stream (https://fastify.dev/docs/latest/Reference/Hooks/#preserialization):
   * the CSV export came out without going through the detector. `onSend` covers the already
   * serialized CSV and JSON body that did not go through the first.
   */
  describe('an already serialized body (onSend)', () => {
    async function detectSent(
      contentType: string,
      body: string,
      scannedBefore = false,
    ): Promise<string | null> {
      let detected: string | null = null
      await inRequest({ url: '/rows/export-csv' }, async (request, reply) => {
        reply.header('content-type', contentType)
        try {
          if (scannedBefore) await hook().handle(request, { ok: true })
          await hook().handleSent(request, reply, body)
        } catch (error) {
          if (!(error instanceof Error)) throw error
          detected = error.message
        }
      })
      return detected
    }

    it('acusa hash num CSV exportado', async () => {
      const csv = `nome;senha\nFulano;${BCRYPT}\n`

      expect(await detectSent('text/csv; charset=utf-8', csv)).toContain(
        'hash bcrypt',
      )
    })

    it('flags a secret in JSON sent as a string', async () => {
      const json = JSON.stringify({ password: BCRYPT })

      expect(await detectSent('application/json', json)).toContain(
        'hash bcrypt',
      )
    })

    it('does not reread what preSerialization already read', async () => {
      const json = JSON.stringify({ password: BCRYPT })

      expect(await detectSent('application/json', json, true)).toBeNull()
    })

    it('lets through a file and a page, which are not API data', async () => {
      expect(await detectSent('text/html', `<p>${BCRYPT}</p>`)).toBeNull()
    })
  })

  /**
   * The hook reads every string of every response in production too, so a
   * stored row value must not cost more than its length.
   */
  describe('cost', () => {
    const BUDGET_MS = 1_000

    it('reads a long run of `-eyJ` without a dot in linear time', async () => {
      const started = performance.now()

      expect(await detect({ text: '-eyJ'.repeat(50_000) })).toBeNull()
      expect(performance.now() - started).toBeLessThan(BUDGET_MS)
    })

    it('reads a long run of `mongodb://` without credential in linear time', async () => {
      const started = performance.now()

      expect(
        await detect({ text: `mongodb://${'a'.repeat(5_000)}`.repeat(50) }),
      ).toBeNull()
      expect(performance.now() - started).toBeLessThan(BUDGET_MS)
    })

    it('still finds a JWT at the end of a long token run', async () => {
      const token =
        'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2OGIwMDAwMDAwMDAwMCJ9.KJ3nQx7ZpL2mR8vTbYcW4dHgFsE1aUoI'
      const started = performance.now()

      expect(
        await detect({ text: `${'-eyJ'.repeat(50_000)}-${token}` }),
      ).toContain('token JWT')
      expect(performance.now() - started).toBeLessThan(BUDGET_MS)
    })
  })
})
