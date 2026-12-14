import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FIELD_TYPE } from '@lowcodejs/shared'
import type { TableImportColumnConfig } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { type Db, type Document, MongoClient } from 'mongodb'
import { afterEach } from 'vitest'

import DocTranscriptionConfigService from '#extensions/core/tools/doc-transcription/doc-transcription-config.service'
import type { DocTranscriptionConfig } from '#extensions/core/tools/doc-transcription/doc-transcription.types'
import DocTranscriptionDocumentTranscribeUseCase from '#extensions/core/tools/doc-transcription/documents/transcribe/transcribe.use-case'
import type FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import type { FieldVisibilityInput } from '#services/field-visibility/field-visibility.service'
import type { HttpOutboundContract } from '#services/http-outbound/http-outbound.contract'
import type {
  ScriptExecutionContract,
  ScriptExecutionInput,
} from '#services/script-execution/script-execution.contract'
import type { ExecutionResult } from '#services/script-execution/script-execution.contract'
import LocalStorageService from '#services/storage/internal/local-storage/local-storage.service'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { provide } from '#tests/di-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { provideOutbound } from '#tests/outbound-fixtures'

/**
 * Small fixtures of the unit specs, each one copied across several files
 * of `tests/`.
 */

/**
 * Runs a table script in the runner with the sandbox specs' context:
 * table `tabela-de-teste`, action `novo_registro`, moment `antes_salvar`.
 */
export function runScript(
  service: ScriptExecutionContract,
  code: string,
  options: {
    doc?: ScriptExecutionInput['doc']
    fields?: ScriptExecutionInput['fields']
    userId?: string
  } = {},
): Promise<ExecutionResult> {
  return service.execute({
    code,
    doc: options.doc ?? {},
    tableSlug: 'tabela-de-teste',
    fields: options.fields ?? [],
    context: {
      userAction: 'novo_registro',
      executionMoment: 'antes_salvar',
      userId: options.userId,
    },
  })
}

/**
 * `LocalStorageService` in a temporary directory, deleted after each case.
 * `config` receives the root and returns the `StorageConfig` double. Registers the
 * `afterEach`; call it at the top of the spec and use the return inside the case.
 */
export function useTempLocalStorage(
  prefix: string,
  config: (root: string) => object,
): () => Promise<{ root: string; local: LocalStorageService }> {
  let root = ''

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true })
  })

  return async () => {
    root = await mkdtemp(join(tmpdir(), prefix))
    const local = configureServiceTest({
      service: LocalStorageService,
      mocks: [provide(StorageConfigContract, config(root))],
    })
    return { root, local }
  }
}

/** The transcription tool configuration: one document type (CNH). */
export function transcriptionConfig(
  overrides: Partial<DocTranscriptionConfig> = {},
): DocTranscriptionConfig {
  return {
    apiUrl: 'https://transcritor.example',
    apiKey: 'chave',
    model: null,
    documentTypes: [
      {
        id: 'cnh',
        name: 'CNH',
        description: null,
        responseFields: [{ key: 'numero', label: 'Número', type: 'string' }],
      },
    ],
    ...overrides,
  }
}

/**
 * The container's transcription use-case, with the fixed configuration. Without
 * `useContainer` (the specs use `vi.mock`): the dependencies come in through the token,
 * and the egress guard is the real one, unless the spec passes its own.
 */
export function transcribeUseCase(
  config: DocTranscriptionConfig,
  outbound?: HttpOutboundContract,
): DocTranscriptionDocumentTranscribeUseCase {
  return configureServiceTest({
    service: DocTranscriptionDocumentTranscribeUseCase,
    mocks: [
      provide(DocTranscriptionConfigService, {
        getOrCreate: (): Promise<DocTranscriptionConfig> =>
          Promise.resolve(config),
      }),
      provideOutbound(outbound),
    ],
  })
}

/** The hidden slugs: a fixed list, or computed from the input. */
type HiddenSlugs = string[] | ((input: FieldVisibilityInput) => Set<string>)

/**
 * A `FieldVisibilityService` double: records the requested context in
 * `contexts` and hides `hidden` (a fixed list or computed from the input).
 * `deleteHidden` makes `project` delete the hidden keys; without it, identity.
 */
export class StubFieldVisibility implements Pick<
  FieldVisibilityService,
  'hiddenSlugs' | 'project'
> {
  contexts: string[] = []

  constructor(
    private readonly hidden: HiddenSlugs = [],
    private readonly deleteHidden = false,
  ) {}

  async hiddenSlugs(input: FieldVisibilityInput): Promise<Set<string>> {
    this.contexts.push(input.context)
    if (typeof this.hidden === 'function') return this.hidden(input)
    return new Set(this.hidden)
  }

  project<T extends object>(target: T, hidden: Set<string>): T {
    if (!this.deleteHidden) return target
    for (const slug of hidden) Reflect.deleteProperty(target, slug)
    return target
  }
}

export function stubFieldVisibility(
  hidden: HiddenSlugs = [],
  options: { deleteHidden?: boolean } = {},
): StubFieldVisibility {
  return new StubFieldVisibility(hidden, options.deleteHidden)
}

/** A call recorded by the fake collection. */
export type RecordedCall = { method: string; args: Document[] }

/** The `arg` argument of the `call` call the double recorded. */
export function argOf(
  calls: ReadonlyArray<RecordedCall>,
  call: number,
  arg = 0,
): Document {
  return itemAt(itemAt(calls, call).args, arg)
}

/**
 * A fake collection: every method call becomes a record in `calls`.
 * `result` decides the return per method; the default is `Promise<null>`.
 */
export function recordingCollection(
  calls: RecordedCall[],
  result: (method: string) => unknown = (): Promise<null> =>
    Promise.resolve(null),
): object {
  return new Proxy(
    {},
    {
      get:
        (_target, method: string): unknown =>
        (...args: Document[]): unknown => {
          calls.push({ method, args })
          return result(method)
        },
    },
  )
}

/** The file import column: TEXT_SHORT included, without a format. */
export function columnConfig(
  overrides: Partial<TableImportColumnConfig> = {},
): TableImportColumnConfig {
  return {
    index: 0,
    name: 'Coluna',
    type: FIELD_TYPE.TEXT_SHORT,
    format: null,
    included: true,
    multiple: false,
    normalizeCase: true,
    delimiter: null,
    options: [],
    relation: null,
    ...overrides,
  }
}

/**
 * The driver's `Db` with `collection()` swapped for `recordingCollection`. The
 * `Db` and the `Collection` are the real ones of a `MongoClient` that never
 * connects (no operation reaches them): the `Proxy` inherits the target's type, and
 * the spec gets the whole `Db` without a cast.
 */
export function recordingDb(
  calls: RecordedCall[],
  result?: (method: string) => unknown,
): () => Db {
  const db = new MongoClient('mongodb://127.0.0.1:1').db('recording')
  const recorded = recordingCollection(calls, result)
  const collection = new Proxy(db.collection('recording'), {
    get: (_target, method): unknown => Reflect.get(recorded, method),
  })
  const proxied = new Proxy(db, {
    get: (target, key): unknown => {
      if (key === 'collection') return (): typeof collection => collection
      return Reflect.get(target, key)
    },
  })
  return () => proxied
}
