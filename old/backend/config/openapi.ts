/**
 * What the code cannot declare about the API documentation.
 *
 * Path, method, security, payload, response and errors are all derived
 * by the generator (`scripts/openapi/`). What remains is the label: in which sidebar
 * group each route shows up, and with which noun its summary is built.
 *
 * The document identity (`info`, `servers`, `securitySchemes`) stays in
 * `start/kernel.ts`, where `@fastify/swagger` is registered — this file does not
 * duplicate it.
 */

export type TagRule = {
  /**
   * Path prefix matching, already in OpenAPI form (`{slug}`, not
   * `:slug`). **The longest prefix wins**, and that is why
   * `/tables/{slug}/fields` is not swallowed by `/tables`.
   */
  readonly prefix: string
  /** Group label in the Scalar sidebar. */
  readonly name: string
  readonly description: string
  /**
   * They feed the derived summary: `create` + `usuario` becomes "Criar usuario",
   * `paginated` + `usuarios` becomes "Listar usuarios". One pair per group covers its
   * ~12 CRUD operations; the alternative was a summary written by hand per
   * operation, which is where documentation starts to age.
   *
   * A group without a pair gets no derived summary, and its operations declare
   * `summary` in the controller `docs`.
   */
  readonly singular?: string
  readonly plural?: string
}

/**
 * The matching is by **path**, not by feature folder nor by route
 * name: `menu/pages/` is the Menu entity but answers at `/pages`, and
 * `user/authentication/` answers at `/authentication`. The path is what the
 * API consumer sees, and it is how the groups already are today.
 */
export const TAGS: ReadonlyArray<TagRule> = [
  {
    prefix: '/',
    name: 'Início',
    description: 'Raiz da API. Redireciona para a referência.',
  },
  {
    prefix: '/health-check',
    name: 'Saúde',
    description: 'Sonda de disponibilidade, usada por orquestrador e monitor.',
  },

  // ── Accounts and access ─────────────────────────────────────────────────
  {
    prefix: '/authentication',
    name: 'Autenticação',
    description:
      'Sessão em cookie `httpOnly` (RS256). O corpo do sign-in é vazio: os ' +
      'tokens são efeito colateral, e o cliente nunca os manipula.',
  },
  {
    prefix: '/users',
    name: 'Usuários',
    description:
      'Contas da instalação. Exigem a capacidade `MANAGE_USERS`, com uma ' +
      'exceção deliberada: a listagem fica apenas autenticada, porque ' +
      'alimenta os seletores de campo USER em toda a aplicação.',
    singular: 'usuário',
    plural: 'usuários',
  },
  {
    prefix: '/profile',
    name: 'Perfil',
    description: 'A própria conta do requisitante, sem exigir capacidade.',
    singular: 'perfil',
  },
  {
    prefix: '/user-metadata-groups',
    name: 'Metadados do Usuário',
    description:
      'Grupos de campos que estendem o usuário da instalação. Qualquer conta ' +
      'autenticada lê a definição (o perfil precisa renderizá-la); só MASTER ' +
      'grava. O valor de cada campo mora em `users.metadata.<grupo>.<campo>`.',
    singular: 'grupo de metadados',
    plural: 'grupos de metadados',
  },
  {
    prefix: '/user-group',
    name: 'Grupos de Usuários',
    description:
      'Grupos custom com hierarquia (`encompasses`). O acesso efetivo de uma ' +
      'conta é o fecho transitivo de `{group} ∪ groups`.',
    singular: 'grupo',
    plural: 'grupos',
  },
  {
    prefix: '/permissions',
    name: 'Permissões',
    description:
      'Catálogo das 24 permissões atribuíveis a um grupo: 12 de tabela e 12 ' +
      'capacidades de área.',
    singular: 'permissão',
    plural: 'permissões',
  },

  // ── Low-code ────────────────────────────────────────────────────────
  {
    prefix: '/tables',
    name: 'Tabelas',
    description:
      'As tabelas dinâmicas. Cada `slug` vira uma collection no banco de ' +
      'dados de dados, com o schema montado em runtime a partir dos campos.',
    singular: 'tabela',
    plural: 'tabelas',
  },
  {
    prefix: '/tables/{slug}/fields',
    name: 'Campos',
    description:
      'Configuração de campo de uma tabela: tipo, formato, validações e ' +
      'visibilidade por contexto (`list`/`form`/`detail`).',
    singular: 'campo',
    plural: 'campos',
  },
  {
    prefix: '/tables/{slug}/groups/{groupSlug}/fields',
    name: 'Campos de Grupo',
    description: 'Campos dentro de um grupo de campos (`FIELD_GROUP`).',
    singular: 'campo do grupo',
    plural: 'campos do grupo',
  },
  {
    prefix: '/tables/{slug}/rows',
    name: 'Registros',
    description:
      'Os dados. A forma varia conforme os campos configurados na tabela, ' +
      'então o contrato aqui é aberto por desenho — não há model estático de ' +
      'onde derivá-lo.',
    singular: 'registro',
    plural: 'registros',
  },
  {
    prefix: '/tables/{slug}/rows/{rowId}/groups/{groupSlug}',
    name: 'Registros de Grupo',
    description: 'Itens de um grupo de campos dentro de um registro.',
    singular: 'item do grupo',
    plural: 'itens do grupo',
  },
  {
    prefix: '/tables/{slug}/relationships',
    name: 'Relacionamentos',
    description:
      'Definições e vínculos entre tabelas. Os links são a fonte de verdade ' +
      '— não há fallback embedded.',
    singular: 'relacionamento',
    plural: 'relacionamentos',
  },

  // ── Navigation and configuration ────────────────────────────────────────
  {
    prefix: '/menu',
    name: 'Menu',
    description: 'Itens de navegação, com visibilidade por binding de grupo.',
    singular: 'item de menu',
    plural: 'itens de menu',
  },
  {
    prefix: '/pages',
    name: 'Páginas',
    description: 'Leitura pública de um item de menu do tipo `PAGE`.',
    singular: 'página',
    plural: 'páginas',
  },
  {
    prefix: '/notifications',
    name: 'Notificações',
    description: 'Notificações in-app do requisitante, entregues por socket.',
    singular: 'notificação',
    plural: 'notificações',
  },
  {
    prefix: '/setting',
    name: 'Configurações',
    description:
      'O documento Setting: branding, locale, paginação, SMTP, storage e IA. ' +
      'É onde vive a configuração de domínio que não é variável de ambiente.',
    singular: 'configuração',
  },
  {
    prefix: '/templates',
    name: 'Templates',
    description:
      'Temas da área administrativa, lidos da pasta TEMPLATES_DIR. O catálogo é ' +
      'restrito; a folha de estilo, as fontes e a miniatura são públicas, porque o ' +
      'login também é tematizado.',
    singular: 'template',
    plural: 'templates',
  },
  {
    prefix: '/setup',
    name: 'Configuração Inicial',
    description:
      'O assistente da primeira execução, que cria o usuário MASTER e o ' +
      'ambiente padrão.',
  },
  {
    prefix: '/workspaces',
    name: 'Workspaces',
    description:
      'Os ambientes. A instalação é o ambiente padrão; os seguintes nascem ' +
      'ao lado dele, vazios ou clonando a estrutura de outro.',
    singular: 'ambiente',
    plural: 'ambientes',
  },

  // ── Files ────────────────────────────────────────────────────────
  {
    prefix: '/storage',
    name: 'Armazenamento',
    description:
      'Arquivos, em driver local ou S3-compatível. O upload vai em partes ' +
      'com URL pré-assinada nos dois.',
    singular: 'arquivo',
    plural: 'arquivos',
  },
  {
    prefix: '/files',
    name: 'Armazenamento',
    description: 'Upload em partes: plano, envio, conclusão e download.',
    singular: 'arquivo',
    plural: 'arquivos',
  },
  {
    prefix: '/storage/migration',
    name: 'Migração de Armazenamento',
    description:
      'Cópia dos arquivos existentes quando o MASTER troca o driver, em ' +
      'background e sem downtime.',
  },
  {
    prefix: '/chat',
    name: 'Chat',
    description: 'Anexo do assistente. A conversa em si é WebSocket, não REST.',
  },

  // ── Observabilidade ─────────────────────────────────────────────────
  {
    prefix: '/logs',
    name: 'Logs',
    description: 'Trilha de auditoria das operações.',
    singular: 'log',
    plural: 'logs',
  },
  {
    prefix: '/error-logs',
    name: 'Histórico de erros',
    description:
      'Respostas de erro registradas pelo hook global, para diagnóstico.',
    singular: 'erro',
    plural: 'erros',
  },

  // ── Extensions ───────────────────────────────────────────────────────
  {
    prefix: '/extensions',
    name: 'Extensões',
    description:
      'Catálogo de plugins, módulos e ferramentas. Extensão desativada ' +
      'responde 404 no próprio endpoint dela.',
    singular: 'extensão',
    plural: 'extensões',
  },
  {
    prefix: '/e',
    name: 'Extensões',
    description:
      'Endpoints próprios das extensões instaladas, sob o prefixo `/e`.',
  },
  // ── Installation and agents ────────────────────────────────────────────
  {
    prefix: '/version',
    name: 'Instância',
    description:
      'Identidade do build em execução: versão, commit e hora de build, para ' +
      'saber o que está rodando antes de abrir um chamado.',
  },
  {
    prefix: '/.well-known',
    name: 'Instância',
    description:
      'Descoberta da instalação para clientes externos (endpoint MCP, versão).',
  },
  {
    prefix: '/openapi.json',
    name: 'Instância',
    description:
      'O documento OpenAPI da instalação, o mesmo que a referência em ' +
      '`/documentation` lê. Só MASTER o recebe.',
  },
  {
    prefix: '/mcp',
    name: 'Agente de IA',
    description:
      'Transporte MCP (streamable HTTP, sem estado) para um agente ler e ' +
      'escrever num quadro Kanban agindo como o dono da credencial. ' +
      'Autenticado por `Authorization: Bearer lcj_…` (ver `/tables/{slug}/ai-access`); ' +
      'o corpo é JSON-RPC, não REST.',
  },
  {
    prefix: '/tools',
    name: 'Tools',
    description: 'Ferramentas que operam sobre tabelas e registros.',
  },
  {
    prefix: '/tools/installation-import',
    name: 'Importar de Outra Instalação',
    description:
      'Conexão, plano, simulação e aplicação da importação vinda de outra ' +
      'instalação do LowCodeJS.',
  },
  {
    prefix: '/tools/doc-transcription',
    name: 'Transcrição de Documentos',
    description: 'Extração de texto de documento enviado.',
  },
  {
    prefix: '/plugins',
    name: 'Plugins',
    description: 'Endpoints de plugin de formulário.',
  },
  {
    prefix: '/plugins/cascade-dropdown',
    name: 'Dropdown em Cascata',
    description: 'Opções de um dropdown filtradas pelo valor de outro campo.',
  },
  {
    prefix: '/plugins/register-ip',
    name: 'Registrar IP',
    description: 'Grava o IP de origem num campo do registro.',
  },
]

/** The document tags, and the tag a route path belongs to. */
export class OpenApiTags {
  /**
   * The groups published in the document, with the prose of each one.
   *
   * Deduplicated by name: two prefixes may fall into the same group — `/storage` and
   * `/files` are both "Armazenamento", `/extensions` and `/e` are both
   * "Extensoes" —, and OpenAPI requires a unique name in `tags`. The first
   * description wins, which is that of the most general prefix.
   */
  static readonly documentTags = (): Array<{
    name: string
    description: string
  }> => {
    const seen = new Map<string, string>()

    for (const tag of TAGS) {
      if (seen.has(tag.name)) continue
      seen.set(tag.name, tag.description)
    }

    return [...seen].map(([name, description]) => ({ name, description }))
  }

  /**
   * The rule that matches a path. Sorts by descending prefix length,
   * so the most specific one wins without depending on the order of the array above.
   */
  static readonly resolveTag = (path: string): TagRule | undefined => {
    const matches = TAGS.filter(function (tag) {
      if (path === tag.prefix) return true
      if (tag.prefix === '/') return false
      return path.startsWith(`${tag.prefix}/`)
    }).sort(function (left, right) {
      return right.prefix.length - left.prefix.length
    })

    return matches[0]
  }
}
