import { readFileSync } from 'node:fs'

import supertest from 'supertest'

import { kernel } from '#start/kernel'

/**
 * The steps of the `/tables/import-file` wizard (import a file as a
 * table): the `table/file-import` actions start from the same upload and the same
 * analysis.
 */
const FIXTURE = new URL('./fixtures/fictional-creature.csv', import.meta.url)

/** Five clients separated by semicolons, with a city column. */
export const CLIENTS_CSV = Buffer.from(
  'nome;email;cidade\nAna;ana@teste.local;Belem\nBruno;bruno@teste.local;Belem\nCarla;carla@teste.local;Santarem\nDiego;diego@teste.local;Maraba\nEva;eva@teste.local;Belem\n',
)

/** The commit body that imports the clients as `listName`. */
export function clientsCommit(listName: string): {
  listName: string
  headerRowIndex: number
  style: string
  columns: Array<Record<string, unknown>>
} {
  return {
    listName,
    headerRowIndex: 0,
    style: 'LIST',
    columns: [
      { index: 0, name: 'Nome', type: 'TEXT_SHORT' },
      { index: 1, name: 'Email', type: 'TEXT_SHORT', format: 'EMAIL' },
      {
        index: 2,
        name: 'Cidade',
        type: 'DROPDOWN',
        options: [
          { label: 'Belem', values: ['Belem'] },
          { label: 'Santarem', values: ['Santarem'] },
          { label: 'Maraba', values: ['Maraba'] },
        ],
      },
    ],
  }
}

/** The wizard's example CSV. */
export function fixture(): Buffer {
  return readFileSync(FIXTURE)
}

/** The step 1 upload; without `cookies`, the request goes without a session. */
export function upload(
  cookies: string[] | null,
  file: Buffer = fixture(),
  filename = 'fictional-creature.csv',
): supertest.Test {
  const request = supertest(kernel.server).post('/tables/imports/file')
  if (cookies) request.set('Cookie', cookies)
  return request.attach('file', file, filename)
}

/** The step 2 analysis, with the chosen header row. */
export function analyze(
  cookies: string[],
  importId: string,
  headerRowIndex: number,
): supertest.Test {
  return supertest(kernel.server)
    .post(`/tables/imports/${importId}/analyze`)
    .set('Cookie', cookies)
    .send({ headerRowIndex })
}
