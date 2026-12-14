import { describe, expect, it } from 'vitest'

import I18nService from '#services/i18n/i18n.service'
import { MONGO_SOURCE } from '#tests/installation-import-fixtures'

import { ImportQueueContract } from './import-queue.contract'
import { ImportQueueFake } from './import-queue.fake'
import { IntrospectionContract } from './introspection.contract'
import { IntrospectionFake } from './introspection.fake'
import type { SourceDescriptor, SourceTable } from './ir.types'

const t = new I18nService().translator('pt-BR')

const SOURCE: SourceDescriptor = {
  url: 'mongodb://legacy:27017',
  systemDatabase: 'lowcodejs',
  dataDatabase: null,
  capabilities: MONGO_SOURCE,
}

const CUSTOMERS: SourceTable = {
  id: 'src-clientes',
  name: 'Clientes',
  slug: 'clientes',
  description: null,
  collection: 'clientes',
  fieldCount: 0,
  rowCount: 2,
  fields: [],
  samples: [],
}

describe('IntrospectionFake', () => {
  it('honours the contract: it is an IntrospectionContract', () => {
    expect(new IntrospectionFake()).toBeInstanceOf(IntrospectionContract)
  })

  it('describes the pinned table and lists its header', async () => {
    const source = new IntrospectionFake()
    source.tables.set('clientes', CUSTOMERS)

    expect(await source.describeTable(t, SOURCE, 'clientes', 5)).toEqual(
      CUSTOMERS,
    )
    const { fields: _fields, samples: _samples, ...summary } = CUSTOMERS
    expect(await source.listTables(t, SOURCE)).toEqual([summary])
    expect(await source.describeTable(t, SOURCE, 'sumida', 5)).toBeNull()
  })

  it('a source that is down refuses the read', async () => {
    const source = new IntrospectionFake()
    source.unreachable = true

    await expect(source.listTables(t, SOURCE)).rejects.toThrow()
    await expect(
      source.describeTable(t, SOURCE, 'clientes', 5),
    ).rejects.toThrow()
  })
})

describe('ImportQueueFake', () => {
  it('honours the contract: it is an ImportQueueContract', () => {
    expect(new ImportQueueFake()).toBeInstanceOf(ImportQueueContract)
  })

  it('keeps the job under the id the caller stored', async () => {
    const queue = new ImportQueueFake()
    const job = {
      jobId: 'job-1',
      planId: 'plan-1',
      actorUserId: 'u-1',
      locale: 'pt-BR',
      workspace: null,
    } as const

    expect(await queue.enqueue(job)).toBe('job-1')
    await queue.close()

    expect(queue.enqueued).toEqual([job])
    expect(queue.closed).toBe(true)
  })
})
