import type { SchemaObject } from './types'

/**
 * What the derived JSON Schema does not say about a field.
 *
 * Zod carried the prose in the schema itself (`.describe()`); Zod has no
 * metadata channel, and that is why it lives here. The fixes are applied **by
 * field name**, in any payload where the field appears -- the permission binding
 * `kind` appears in table, field and menu, and declaring the same
 * explanation in the three was guaranteeing the fourth would be born without it.
 *
 * It is not an escape hatch to describe the contract: shape, type and requiredness
 * come from the validator. Only what no rule expresses goes here -- why the field
 * exists, and what the value means on the other side.
 *
 * It lives in `core/openapi/` and not in `features/`: the consumer is `schema`,
 * the bottom layer with 643 importers, and importing from `features/` was the
 * only arrow pointing from core upwards.
 */
export const FIELD_PATCHES: Readonly<Record<string, SchemaObject>> = {
  kind: {
    description:
      'Alvo: PUBLIC (qualquer pessoa, inclusive sem login), NOBODY ' +
      '(ninguem) ou GROUP (apenas o grupo informado em `group`). Para GROUP ' +
      'vale a regra de intersecao: o usuario tambem precisa da permissao ' +
      'global correspondente no seu grupo.',
  },
  group: {
    description:
      'Id do grupo liberado quando `kind` = GROUP; null caso contrario.',
  },
  permissions: {
    description:
      'Permissoes por acao da tabela (binding Grupo/Publico/Ninguem). O acesso ' +
      'efetivo e a intersecao: alem do binding liberar, o usuario precisa da ' +
      'permissao global da acao no seu grupo. Dono e membros (members[]) sao ' +
      'concessoes explicitas e nao dependem dessa intersecao.',
  },
}
