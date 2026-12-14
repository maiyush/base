/**
 * Seed of the SOURCE installation (mongo-source, port 27018).
 *
 * Reproduces an old LowCodeJS installation, deliberately prior to all
 * the migrations that changed the shape of the metadata:
 *
 * - pre-multi-tenant .......... no `workspaces` collection, no `workspace` field
 * - pre-dual-connection ....... dynamic collections inside the system database
 * - pre-permissions ........... `visibility`/`collaboration`/`administrators`
 *                               on the table and `showInList`/`showInForm`/
 *                               `showInDetail` on the field
 * - pre-relationship-defs ..... no `relationship-definitions`, no
 *                               `relationship-links`, no `relationshipId`
 *
 * Runs as a standalone script, outside the kernel; that is why it writes with the native
 * driver and not with the models (the models of this version no longer exist).
 *
 * At the end it creates the `importer` user with the `read` role. It is with it that the plugin
 * connects: read-only by credential, not by discipline.
 *
 *   docker compose -f backend/docker-compose.yml --profile import up -d
 *   cd backend && cp .env.test.import.example .env.test.import
 *   cd backend && pnpm test:import:seed
 */
import { format } from 'node:util'

import type { Merge } from '@lowcodejs/shared'
import { config } from 'dotenv'
import { MongoClient, ObjectId, type Db } from 'mongodb'

import { Env } from '#start/env'

import type { SourceDocument } from '../source-reader.contract'

config({ path: ['.env.test.local', '.env.test'] })
config({ path: '.env.test.import', override: true })

type Oid = ObjectId

/** Fixed dates: the seed needs to be reproducible across runs. */
const CREATED_AT = new Date('2021-03-14T10:00:00.000Z')

const OWNER_ID = new ObjectId('64f0000000000000000000a1')

/**
 * Ids of the dropdown options at the SOURCE. They differ from the ids the target
 * will generate, and that is exactly the point of `valueMaps`: the pairing has to
 * happen by label, never by id.
 */
const OPTION_ID = {
  situacaoAtivo: 'lg-4b1e7a20',
  situacaoInativo: 'lg-9c33fd81',
  situacaoSuspenso: 'lg-01af62c4',
  statusAberto: 'lg-77de10b9',
  statusPago: 'lg-2a5c8e03',
  statusCancelado: 'lg-b6f94d17',
  prioridadeBaixa: 'lg-e2801fa6',
  prioridadeMedia: 'lg-53c7b04e',
  prioridadeAlta: 'lg-8fa16d92',
}

const SCHEMA_TYPE_BY_FIELD_TYPE: Record<string, string> = {
  TEXT_SHORT: 'String',
  TEXT_LONG: 'String',
  DROPDOWN: 'String',
  DATE: 'Date',
  FILE: 'ObjectId',
  RELATIONSHIP: 'ObjectId',
  CREATOR: 'ObjectId',
  CREATED_AT: 'Date',
  IDENTIFIER: 'ObjectId',
}

const MULTIVALUED_FIELD_TYPES = ['DROPDOWN', 'FILE']

type DropdownOption = {
  id: string
  label: string
  color: string | null
}

type LegacyFieldInput = {
  name: string
  slug: string
  type: string
  format?: string | null
  required?: boolean
  multiple?: boolean
  native?: boolean
  dropdown?: DropdownOption[] | null
  relationship?: SourceDocument | null
}

type LegacyField = {
  _id: Oid
  name: string
  slug: string
  type: string
  format: string | null
  required: boolean
  multiple: boolean
  showInList: boolean
  showInForm: boolean
  showInDetail: boolean
  showInFilter: boolean
  dropdown: DropdownOption[] | null
  category: null
  relationship: SourceDocument | null
  validations: unknown[]
  widthInForm: number
  widthInList: number
  widthInDetail: number
  locked: boolean
  native: boolean
  defaultValue: null
  tip: null
  group: null
  trashed: boolean
  trashedAt: Date | null
  createdAt: Date
  updatedAt: Date
  __v: number
}

/** The legacy source the installation import suite reads, seeded with tables, fields and rows. */
class LegacySourceSeed {
  /**
   * A field in the old format: the loose visibility booleans still exist and
   * there is no `permissions`. `relationship` has neither `relationshipId` nor `side`.
   */
  static readonly buildLegacyField = (input: LegacyFieldInput): LegacyField => {
    return {
      _id: new ObjectId(),
      name: input.name,
      slug: input.slug,
      type: input.type,
      format: input.format ?? null,
      required: input.required ?? false,
      multiple: input.multiple ?? false,
      showInList: true,
      showInForm: true,
      showInDetail: true,
      showInFilter: false,
      dropdown: input.dropdown ?? null,
      category: null,
      relationship: input.relationship ?? null,
      validations: [],
      widthInForm: 50,
      widthInList: 10,
      widthInDetail: 50,
      locked: false,
      native: input.native ?? false,
      defaultValue: null,
      tip: null,
      group: null,
      trashed: false,
      trashedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    }
  }

  /** `_schema` in the old format, same idea as the current one: the key is the slug. */
  private static readonly buildLegacySchema = (
    fields: LegacyField[],
  ): SourceDocument => {
    const schema: SourceDocument = {}

    for (const field of fields) {
      if (field.type === 'IDENTIFIER') continue
      if (field.type === 'CREATED_AT') continue

      const type = SCHEMA_TYPE_BY_FIELD_TYPE[field.type] ?? 'String'
      const definition: SourceDocument = { type, required: false }

      if (MULTIVALUED_FIELD_TYPES.includes(field.type)) {
        schema[field.slug] = [definition]
        continue
      }

      schema[field.slug] = definition
    }

    return schema
  }

  /**
   * A table in the old format: `visibility`/`collaboration`/`administrators` in
   * place of `permissions`/`members`.
   */
  static readonly buildLegacyTable = (
    input: LegacyTableInput,
  ): Merge<SourceDocument, { _id: Oid }> => {
    return {
      _id: new ObjectId(),
      name: input.name,
      slug: input.slug,
      description: input.description,
      logo: null,
      type: 'TABLE',
      style: 'LIST',
      owner: OWNER_ID,
      fields: input.fields.map((field) => field._id),
      visibility: 'PUBLIC',
      collaboration: 'RESTRICTED',
      administrators: [OWNER_ID],
      _schema: LegacySourceSeed.buildLegacySchema(input.fields),
      fieldOrderList: input.fields.map((field) => field.slug),
      fieldOrderForm: input.fields.map((field) => field.slug),
      fieldOrderFilter: [],
      fieldOrderDetail: [],
      groups: [],
      methods: { onLoad: null, beforeSave: null, afterSave: null },
      order: { field: null, direction: null },
      trashed: false,
      trashedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    }
  }

  /**
   * The dirt is injected by index, not by drawing: the suite needs the
   * same row to break the same way on every run.
   */
  private static readonly buildClienteRow = (index: number): SourceDocument => {
    const row: SourceDocument = {
      _id: new ObjectId(),
      nome_completo: `Cliente ${String(index).padStart(4, '0')}`,
      email_contato: `cliente${index}@legado.test`,
      situacao: [OPTION_ID.situacaoAtivo],
      nascimento: new Date(
        Date.UTC(1970 + (index % 40), index % 12, 1 + (index % 28)),
      ),
      observacoes: `Observação do cliente ${index}.`,
      anexos: [],
      creator: OWNER_ID,
      status: 'published',
      trashed: false,
      trashedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    }

    if (index % 5 === 0) row.situacao = [OPTION_ID.situacaoInativo]
    if (index % 11 === 0) row.situacao = [OPTION_ID.situacaoSuspenso]

    // Required at the source, null all the same; it happens.
    if (index % 37 === 0) row.nome_completo = null

    // A key simply absent from the document.
    if (index % 41 === 0) delete row.email_contato

    // A dropdown value that does not exist in the field's own catalog.
    if (index % 53 === 0) row.situacao = ['lg-opcao-que-sumiu']

    // A date stored as a string, in an ambiguous format (day/month or month/day?).
    if (index % 59 === 0) row.nascimento = '03/04/2021'

    // A text field holding an object, a leftover from an even older version.
    if (index % 71 === 0) row.observacoes = { texto: `Observação ${index}` }

    return row
  }

  private static readonly buildPedidoRow = (
    index: number,
    clienteIds: Oid[],
  ): SourceDocument => {
    const row: SourceDocument = {
      _id: new ObjectId(),
      numero: String(1000 + index),
      valor_total: (index * 7.5 + 10).toFixed(2),
      status_pedido: [OPTION_ID.statusAberto],
      data_pedido: new Date(Date.UTC(2022, index % 12, 1 + (index % 28))),
      cliente: clienteIds[index % clienteIds.length] ?? null,
      creator: OWNER_ID,
      status: 'published',
      trashed: false,
      trashedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    }

    if (index % 3 === 0) row.status_pedido = [OPTION_ID.statusPago]
    if (index % 17 === 0) row.status_pedido = [OPTION_ID.statusCancelado]

    // Text where the target expects a number.
    if (index % 43 === 0) row.valor_total = 'mil e duzentos'

    // A plain number where the field is a string; Mongo accepted it, the schema did not complain.
    if (index % 47 === 0) row.numero = 1000 + index

    if (index % 61 === 0) row.valor_total = null

    // A reference pointing to a customer that no longer exists.
    if (index % 67 === 0) row.cliente = new ObjectId('64f00000000000000000dead')

    return row
  }

  private static readonly buildChamadoRow = (index: number): SourceDocument => {
    const row: SourceDocument = {
      _id: new ObjectId(),
      titulo: `Chamado ${String(index).padStart(4, '0')}`,
      prioridade: [OPTION_ID.prioridadeMedia],
      descricao: `Descrição detalhada do chamado ${index}.`,
      abertura: new Date(Date.UTC(2023, index % 12, 1 + (index % 28))),
      creator: OWNER_ID,
      status: 'published',
      trashed: false,
      trashedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    }

    if (index % 4 === 0) row.prioridade = [OPTION_ID.prioridadeAlta]
    if (index % 9 === 0) row.prioridade = [OPTION_ID.prioridadeBaixa]

    // A dropdown as a loose string, outside the array.
    if (index % 29 === 0) row.prioridade = OPTION_ID.prioridadeAlta

    if (index % 31 === 0) row.descricao = null

    return row
  }

  private static readonly insertInChunks = async (
    db: Db,
    collection: string,
    documents: SourceDocument[],
  ): Promise<void> => {
    for (let start = 0; start < documents.length; start += INSERT_CHUNK) {
      const chunk = documents.slice(start, start + INSERT_CHUNK)
      await db.collection(collection).insertMany(chunk)
    }
  }

  /**
   * The user lives in `admin.system.users`, so `dropDatabase` does not remove it:
   * it drops it before creating so the seed stays rerunnable.
   */
  private static readonly createReadOnlyUser = async (
    db: Db,
    database: string,
  ): Promise<void> => {
    const username = Env.IMPORT_TEST_SOURCE_USER
    const password = Env.IMPORT_TEST_SOURCE_PASSWORD

    if (!username || !password) {
      throw new Error(
        'IMPORT_TEST_SOURCE_USER e IMPORT_TEST_SOURCE_PASSWORD são obrigatórios',
      )
    }

    try {
      await db.command({ dropUser: username })
    } catch {
      // Usuario ainda nao existia; primeira execucao do seed.
    }

    await db.command({
      createUser: username,
      pwd: password,
      roles: [{ role: 'read', db: database }],
    })

    process.stdout.write(
      `${format(`[seed] usuário "${username}" criado com role read em ${database}`)}\n`,
    )
  }

  static readonly seed = async (): Promise<void> => {
    const url = Env.IMPORT_TEST_SOURCE_ROOT_URL
    const database = Env.IMPORT_TEST_SOURCE_DB

    if (!url || !database) {
      throw new Error(
        'IMPORT_TEST_SOURCE_ROOT_URL e IMPORT_TEST_SOURCE_DB são obrigatórios; confira o .env.test.import (copia de .env.test.import.example)',
      )
    }

    const client = new MongoClient(url)
    await client.connect()
    try {
      await LegacySourceSeed.populate(client.db(database), database)
    } finally {
      await client.close()
    }
  }

  private static readonly populate = async (
    db: Db,
    database: string,
  ): Promise<void> => {
    await db.dropDatabase()

    const clienteRows: SourceDocument[] = []
    for (let index = 0; index < CLIENTES_COUNT; index += 1) {
      clienteRows.push(LegacySourceSeed.buildClienteRow(index))
    }

    const clienteIds: Oid[] = []
    for (const row of clienteRows) {
      if (row._id instanceof ObjectId) clienteIds.push(row._id)
    }

    const pedidoRows: SourceDocument[] = []
    for (let index = 0; index < PEDIDOS_COUNT; index += 1) {
      pedidoRows.push(LegacySourceSeed.buildPedidoRow(index, clienteIds))
    }

    const chamadoRows: SourceDocument[] = []
    for (let index = 0; index < CHAMADOS_COUNT; index += 1) {
      chamadoRows.push(LegacySourceSeed.buildChamadoRow(index))
    }

    // Metadata. No document carries a `workspace` field, and there is no `workspaces`
    // collection, which is what the capability detector has to notice.
    await db.collection('users').insertOne({
      _id: OWNER_ID,
      name: 'Administrador Legado',
      email: 'admin@legado.test',
      role: 'MASTER',
      status: 'ACTIVE',
      trashed: false,
      trashedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    })

    // A Setting without ANY migration marker: an installation prior to all of them.
    await db.collection('settings').insertOne({
      _id: new ObjectId(),
      SETUP_COMPLETED: true,
      APPLICATION_NAME: 'LowCodeJS Legado',
      LOCALE: 'pt-BR',
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      __v: 0,
    })

    await db
      .collection('fields')
      .insertMany([...clientesFields, ...pedidosFields, ...chamadosFields])

    await db
      .collection('tables')
      .insertMany([clientesTable, pedidosTable, chamadosTable])

    // Dynamic collections in the SAME database as the metadata: pre-dual-connection.
    await LegacySourceSeed.insertInChunks(db, 'clientes', clienteRows)
    await LegacySourceSeed.insertInChunks(db, 'pedidos', pedidoRows)
    await LegacySourceSeed.insertInChunks(db, 'chamados', chamadoRows)

    await LegacySourceSeed.createReadOnlyUser(db, database)

    process.stdout.write(
      `${format(
        `[seed] instalação legada montada em ${database}: ` +
          `3 tabelas, ${clientesFields.length + pedidosFields.length + chamadosFields.length} campos, ` +
          `${clienteRows.length + pedidoRows.length + chamadoRows.length} registros`,
      )}\n`,
    )
  }
}

type LegacyTableInput = {
  name: string
  slug: string
  description: string
  fields: LegacyField[]
}

// ============================================================
// Definition of the three legacy tables
// ============================================================

const clientesFields = [
  LegacySourceSeed.buildLegacyField({
    name: 'Identificador',
    slug: 'identificador',
    type: 'IDENTIFIER',
    native: true,
  }),
  // A diverging slug on purpose: the target calls this field `nome`.
  LegacySourceSeed.buildLegacyField({
    name: 'Nome Completo',
    slug: 'nome_completo',
    type: 'TEXT_SHORT',
    required: true,
  }),
  // Diverging by accent and separator: the target calls it `email`.
  LegacySourceSeed.buildLegacyField({
    name: 'E-mail de Contato',
    slug: 'email_contato',
    type: 'TEXT_SHORT',
    format: 'EMAIL',
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Situação',
    slug: 'situacao',
    type: 'DROPDOWN',
    dropdown: [
      { id: OPTION_ID.situacaoAtivo, label: 'Ativo', color: '#16a34a' },
      { id: OPTION_ID.situacaoInativo, label: 'Inativo', color: '#dc2626' },
      { id: OPTION_ID.situacaoSuspenso, label: 'Suspenso', color: '#ca8a04' },
    ],
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Nascimento',
    slug: 'nascimento',
    type: 'DATE',
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Observações',
    slug: 'observacoes',
    type: 'TEXT_LONG',
  }),
  // Out of scope in this version; the compatibility matrix marks `error`.
  LegacySourceSeed.buildLegacyField({
    name: 'Anexos',
    slug: 'anexos',
    type: 'FILE',
    multiple: true,
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Criado em',
    slug: 'criado_em',
    type: 'CREATED_AT',
    native: true,
  }),
]

const chamadosFields = [
  LegacySourceSeed.buildLegacyField({
    name: 'Título',
    slug: 'titulo',
    type: 'TEXT_SHORT',
    required: true,
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Prioridade',
    slug: 'prioridade',
    type: 'DROPDOWN',
    dropdown: [
      { id: OPTION_ID.prioridadeBaixa, label: 'Baixa', color: '#64748b' },
      { id: OPTION_ID.prioridadeMedia, label: 'Média', color: '#ca8a04' },
      { id: OPTION_ID.prioridadeAlta, label: 'Alta', color: '#dc2626' },
    ],
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Descrição',
    slug: 'descricao',
    type: 'TEXT_LONG',
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Abertura',
    slug: 'abertura',
    type: 'DATE',
  }),
]

const clientesTable = LegacySourceSeed.buildLegacyTable({
  name: 'Clientes',
  slug: 'clientes',
  description: 'Cadastro de clientes da instalação legada',
  fields: clientesFields,
})

const chamadosTable = LegacySourceSeed.buildLegacyTable({
  name: 'Chamados',
  slug: 'chamados',
  description: 'Chamados de suporte',
  fields: chamadosFields,
})

/**
 * A relation in the OLD format: points to the target table directly, without
 * `relationshipId` and without `side`. There is no `relationship-definitions` in this
 * installation; the introspection has to mark the field as `unsupported`.
 */
const pedidosFields = [
  LegacySourceSeed.buildLegacyField({
    name: 'Número',
    slug: 'numero',
    type: 'TEXT_SHORT',
    format: 'INTEGER',
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Valor Total',
    slug: 'valor_total',
    type: 'TEXT_SHORT',
    format: 'DECIMAL',
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Status do Pedido',
    slug: 'status_pedido',
    type: 'DROPDOWN',
    dropdown: [
      { id: OPTION_ID.statusAberto, label: 'Aberto', color: '#2563eb' },
      { id: OPTION_ID.statusPago, label: 'Pago', color: '#16a34a' },
      { id: OPTION_ID.statusCancelado, label: 'Cancelado', color: '#dc2626' },
    ],
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Data do Pedido',
    slug: 'data_pedido',
    type: 'DATE',
  }),
  LegacySourceSeed.buildLegacyField({
    name: 'Cliente',
    slug: 'cliente',
    type: 'RELATIONSHIP',
    relationship: {
      table: { _id: clientesTable._id, slug: 'clientes' },
      field: { _id: null, slug: null },
      order: 'asc',
      customLabel: false,
      labelParts: [],
      labelSeparator: ' - ',
      visible: true,
    },
  }),
]

const pedidosTable = LegacySourceSeed.buildLegacyTable({
  name: 'Pedidos',
  slug: 'pedidos',
  description: 'Pedidos vinculados aos clientes',
  fields: pedidosFields,
})

// ============================================================
// Records, with real dirt
// ============================================================

// ============================================================
// Execucao
// ============================================================

const CLIENTES_COUNT = 1500
const PEDIDOS_COUNT = 1200
const CHAMADOS_COUNT = 400
const INSERT_CHUNK = 500

try {
  await LegacySourceSeed.seed()
} catch (error) {
  process.stderr.write(`${format('[seed] falhou:', error)}\n`)
  process.exit(1)
}
