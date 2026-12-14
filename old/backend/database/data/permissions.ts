/**
 * The installation's permission list: plain data, imported by the permission
 * seeder, the suite and the grant of the capability migrations.
 */

import { AREA_CAPABILITY, TABLE_PERMISSION } from '@lowcodejs/shared'
import type { Permission, Merge, ValueOf } from '@lowcodejs/shared'

export type PayloadPermissionSeeder = Merge<
  Pick<Permission, 'name' | 'description'>,
  {
    slug: ValueOf<typeof TABLE_PERMISSION> | ValueOf<typeof AREA_CAPABILITY>
  }
>

/**
 * The installation's 26 permissions: 12 table ones and 14 area capabilities.
 *
 * Exported because **the suite needs them too**. `auth.helper` built its own
 * list, with 18 — `MANAGE_CHAT` was missing —, and so the specs ran against
 * an environment that no `pnpm seed` produces.
 */
export const PERMISSION_SEEDS: ReadonlyArray<PayloadPermissionSeeder> = [
  {
    name: 'Criar tabela',
    slug: TABLE_PERMISSION.CREATE_TABLE,
    description: 'Permite criar uma nova tabela',
  },
  {
    name: 'Editar tabela',
    slug: TABLE_PERMISSION.UPDATE_TABLE,
    description: 'Permite editar dados de uma tabela existente',
  },
  {
    name: 'Remover tabela',
    slug: TABLE_PERMISSION.REMOVE_TABLE,
    description: 'Permite remover ou excluir tabelas existentes',
  },
  {
    name: 'Visualizar tabela',
    slug: TABLE_PERMISSION.VIEW_TABLE,
    description: 'Permite visualizar tabelas existentes',
  },
  {
    name: 'Criar campo',
    slug: TABLE_PERMISSION.CREATE_FIELD,
    description: 'Permite criar um campo em uma tabela existente',
  },
  {
    name: 'Editar campo',
    slug: TABLE_PERMISSION.UPDATE_FIELD,
    description: 'Permite editar dados de um campo em uma tabela existente',
  },
  {
    name: 'Remover campo',
    slug: TABLE_PERMISSION.REMOVE_FIELD,
    description: 'Permite remover ou excluir campos de uma tabela existente',
  },
  {
    name: 'Visualizar campo',
    slug: TABLE_PERMISSION.VIEW_FIELD,
    description: 'Permite visualizar campos de uma tabela existente',
  },
  {
    name: 'Criar registro',
    slug: TABLE_PERMISSION.CREATE_ROW,
    description: 'Permite criar novos registros em uma tabela existente',
  },
  {
    name: 'Editar registro',
    slug: TABLE_PERMISSION.UPDATE_ROW,
    description: 'Permite editar dados de um registro em uma tabela existente',
  },
  {
    name: 'Remover registro',
    slug: TABLE_PERMISSION.REMOVE_ROW,
    description: 'Permite remover registros de uma tabela existente',
  },
  {
    name: 'Visualizar registro',
    slug: TABLE_PERMISSION.VIEW_ROW,
    description: 'Permite visualizar registros de uma tabela existente',
  },
  {
    name: 'Baixar CSV',
    slug: TABLE_PERMISSION.EXPORT_ROW_CSV,
    description:
      'Permite baixar os registros de uma tabela em CSV (exige também visualizar registro)',
  },
  {
    name: 'Enviar CSV',
    slug: TABLE_PERMISSION.IMPORT_ROW_CSV,
    description:
      'Permite importar registros em uma tabela por CSV (exige também criar registro)',
  },
  // System area capabilities (formerly gated by a fixed role).
  {
    name: 'Gerenciar usuários',
    slug: AREA_CAPABILITY.MANAGE_USERS,
    description: 'Permite gerenciar os usuários do sistema',
  },
  {
    name: 'Gerenciar menu',
    slug: AREA_CAPABILITY.MANAGE_MENU,
    description: 'Permite gerenciar as opções de menu',
  },
  {
    name: 'Gerenciar grupos de usuários',
    slug: AREA_CAPABILITY.MANAGE_USER_GROUPS,
    description: 'Permite gerenciar os grupos de usuários e suas permissões',
  },
  {
    name: 'Gerenciar configurações',
    slug: AREA_CAPABILITY.MANAGE_SETTINGS,
    description: 'Permite gerenciar as configurações do sistema',
  },
  {
    name: 'Gerenciar ferramentas',
    slug: AREA_CAPABILITY.MANAGE_TOOLS,
    description: 'Permite gerenciar as ferramentas (extensões do tipo tool)',
  },
  {
    name: 'Gerenciar plugins',
    slug: AREA_CAPABILITY.MANAGE_PLUGINS,
    description: 'Permite gerenciar os plugins',
  },
  {
    name: 'Usar o assistente de IA',
    slug: AREA_CAPABILITY.MANAGE_CHAT,
    description: 'Permite usar o chat do assistente de IA',
  },
  {
    name: 'Gerenciar workspace',
    slug: AREA_CAPABILITY.MANAGE_WORKSPACE,
    description:
      'Permite administrar o workspace: convidar e remover membros, renomear e excluir',
  },
  // One per tool: `MANAGE_TOOLS` alone opened all five at once.
  {
    name: 'Clonar tabela',
    slug: AREA_CAPABILITY.USE_CLONE_TABLE,
    description:
      'Permite clonar a estrutura e, opcionalmente, os registros de uma tabela',
  },
  {
    name: 'Importar e exportar tabela',
    slug: AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT,
    description:
      'Permite exportar a tabela inteira e criar tabelas a partir de um pacote enviado',
  },
  {
    name: 'Gerar dados de teste',
    slug: AREA_CAPABILITY.USE_TEST_DATA_GENERATOR,
    description: 'Permite gerar registros de teste em massa numa tabela',
  },
  {
    name: 'Importar de outra instalação',
    slug: AREA_CAPABILITY.USE_INSTALLATION_IMPORT,
    description:
      'Permite conectar numa instalação de origem e importar tabelas e registros dela',
  },
  {
    name: 'Usar o cofre de senhas',
    slug: AREA_CAPABILITY.USE_PASSWORD_VAULT,
    description:
      'Permite abrir o cofre de senhas e ler os segredos dos canais de que participa',
  },
  {
    name: 'Modelar processos BPM',
    slug: AREA_CAPABILITY.USE_BPM_MODELER,
    description:
      'Permite desenhar processos BPMN e gerar tabelas e métodos a partir deles',
  },
]
