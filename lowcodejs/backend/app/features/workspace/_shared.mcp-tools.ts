import { TABLE_PERMISSION } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'

import type { McpArgumentSchema } from '#services/mcp-arguments/mcp-arguments.service'

/**
 * The catalog of tools the agent sees.
 *
 * **There is no removal tool, and the absence is the guarantee.** It was a product
 * requirement that the agent never deletes a card. Expressing that as the lack of an
 * entry here is stronger than a check: there is nothing to forget to
 * verify, and granting removal would require writing the tool, in the file where
 * the decision is noted. The credential scope enum
 * (`AI_ACCESS_SCOPE`) closes the same door from the other side.
 *
 * `permission` is checked **per call**, against the same
 * `PermissionContract` that decides the access of the REST routes. There is no
 * "AI mode" that skips any guard: the agent is the user that owns the credential, and
 * what they cannot do through the screen they cannot do through here either.
 *
 * The `inputSchema` is raw JSON Schema on purpose. It is what the MCP protocol
 * transmits, and writing it by hand avoids pulling `zod` — which today only exists here
 * as a transitive dependency of the SDK — into a codebase that validates with
 * Zod.
 */
export type ToolDescriptor = {
  readonly name: string
  readonly description: string
  readonly permission: ValueOf<typeof TABLE_PERMISSION>
  /**
   * The annotations `tools/list` publishes (MCP spec, "Tool annotations").
   * `readOnlyHint: true` only on reads; without it the tool counts as a
   * write, and a write by credential requires confirmation in the app
   * (`docs/DECISIONS.md` #37).
   */
  readonly annotations: McpToolAnnotations
  readonly inputSchema: {
    type: 'object'
    properties: Readonly<Record<string, McpArgumentSchema>>
    required?: string[]
    additionalProperties: false
  }
}

/** The subset of the MCP annotations the board declares. */
export type McpToolAnnotations = {
  readonly readOnlyHint: boolean
  readonly destructiveHint?: boolean
}

/** Reads the board and changes nothing. */
const READ_ONLY = { readOnlyHint: true } as const satisfies McpToolAnnotations

/** Writes, but only adds or changes: no tool deletes. */
const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
} as const satisfies McpToolAnnotations

const CARD_ID = {
  type: 'string',
  description: 'Identificador do card, como devolvido por `cards_list`.',
} as const satisfies McpArgumentSchema

export const TOOLS: ReadonlyArray<ToolDescriptor> = [
  {
    name: 'board_read',
    description:
      'Descreve o quadro: nome, colunas na ordem em que aparecem, quantos cards ha em cada uma e quais campos os cards aceitam. Chame isto primeiro — os identificadores de coluna e os slugs de campo saem daqui.',
    permission: TABLE_PERMISSION.VIEW_ROW,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'cards_list',
    description:
      'Lista os cards do quadro, opcionalmente de uma coluna so, na ordem do quadro. Devolve um resumo por card; use `card_read` para o conteudo completo de um.',
    permission: TABLE_PERMISSION.VIEW_ROW,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: {
        list: {
          type: 'string',
          description:
            'Identificador da coluna (campo `id` de uma coluna de `board_read`). Omitido, lista o quadro inteiro. Use `__sem_lista__` para os cards que nao estao em coluna nenhuma.',
        },
        search: { type: 'string', description: 'Busca textual nos cards.' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 500,
          description: 'Teto de cards devolvidos. Padrao 100.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'card_read',
    description:
      'Le um card inteiro: todos os campos, a checklist e os comentarios.',
    permission: TABLE_PERMISSION.VIEW_ROW,
    annotations: READ_ONLY,
    inputSchema: {
      type: 'object',
      properties: { id: CARD_ID },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'card_create',
    description:
      'Cria um card. `fields` aceita qualquer slug de campo que `board_read` listar — as mesmas validacoes e automacoes da tela valem aqui.',
    permission: TABLE_PERMISSION.CREATE_ROW,
    annotations: WRITE,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Titulo do card.' },
        list: {
          type: 'string',
          description:
            'Coluna em que o card nasce. Omitido, o card fica sem coluna.',
        },
        fields: {
          type: 'object',
          description:
            'Demais campos, por slug. Ex.: `{"descricao": "...", "data-de-vencimento": "2026-09-30"}`.',
          additionalProperties: true,
        },
      },
      required: ['title'],
      additionalProperties: false,
    },
  },
  {
    name: 'card_update',
    description:
      'Altera campos de um card. Manda so o que muda; o resto fica como esta. Para trocar de coluna use `card_move`, que tambem acerta a posicao.',
    permission: TABLE_PERMISSION.UPDATE_ROW,
    annotations: WRITE,
    inputSchema: {
      type: 'object',
      properties: {
        id: CARD_ID,
        fields: {
          type: 'object',
          description: 'Campos a alterar, por slug.',
          additionalProperties: true,
        },
      },
      required: ['id', 'fields'],
      additionalProperties: false,
    },
  },
  {
    name: 'card_move',
    description:
      'Move um card para outra coluna e o posiciona nela. Roda as automacoes do card, igual a arrastar na tela.',
    permission: TABLE_PERMISSION.UPDATE_ROW,
    annotations: WRITE,
    inputSchema: {
      type: 'object',
      properties: {
        id: CARD_ID,
        list: {
          type: 'string',
          description:
            'Coluna de destino. `__sem_lista__` tira o card de qualquer coluna.',
        },
        position: {
          type: 'integer',
          minimum: 1,
          description:
            'Posicao dentro da coluna, comecando em 1. Omitido, o card vai para o fim.',
        },
      },
      required: ['id', 'list'],
      additionalProperties: false,
    },
  },
  {
    name: 'card_comment',
    description:
      'Adiciona um comentario ao card, com a autoria do dono da credencial. Nao apaga nem edita comentario existente.',
    permission: TABLE_PERMISSION.UPDATE_ROW,
    annotations: WRITE,
    inputSchema: {
      type: 'object',
      properties: {
        id: CARD_ID,
        text: { type: 'string', description: 'Texto do comentario.' },
      },
      required: ['id', 'text'],
      additionalProperties: false,
    },
  },
  {
    name: 'card_task_set',
    description:
      'Marca ou desmarca um item da checklist do card. O `index` e a posicao do item em `tasks`, como `card_read` devolve, comecando em 1.',
    permission: TABLE_PERMISSION.UPDATE_ROW,
    annotations: WRITE,
    inputSchema: {
      type: 'object',
      properties: {
        id: CARD_ID,
        index: { type: 'integer', minimum: 1 },
        done: { type: 'boolean' },
      },
      required: ['id', 'index', 'done'],
      additionalProperties: false,
    },
  },
]

export const TOOL_BY_NAME: Readonly<Record<string, ToolDescriptor>> =
  Object.fromEntries(TOOLS.map((tool) => [tool.name, tool]))

/** Sentinel value for "card outside any column". */
export const NO_LIST = '__sem_lista__'
