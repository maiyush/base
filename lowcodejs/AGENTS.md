# LowCodeJS: instruções para agentes

Plataforma low-code para montar aplicações com tabelas dinâmicas, formulários, dashboards e
automações; monorepo com a API Fastify (`backend/`) e o app TanStack Start (`frontend/`).

## O padrão Maiyu é seguido estritamente

Este projeto segue o `maiyu-pattern` sem exceção local: arquitetura, árvore de pastas, camadas, nomes,
escrita de código, testes, segurança, i18n e commits. O que o projeto faz diferente da régua é desvio
e se corrige, não se documenta como escolha. Regra que não serve ao projeto muda no upstream
(`maiyu-pattern`) e volta pelo sync; nunca se contorna aqui.

- `_doc-lib/`, `_standards/`, `SKILLS-MAP.md` e `.claude/skills/` são espelho do upstream. Não se editam
  e não recebem arquivo próprio: o sync remove o que sobrar. Página de doc ou skill que só este
  projeto usa entra primeiro no `maiyu-pattern`.
- Início de sessão: `node <maiyu-pattern>/scripts/sync-to-project.mjs . --check`. Divergência ou sobra
  se resolve com o sync antes da tarefa.
- Autor único `Jhollyfer Rodrigues <jhollyfer.fr@gmail.com>`: nenhum commit, PR ou arquivo leva agente
  como autor ou coautor (`Co-Authored-By`, `Claude-Session`, "Generated with").
- `docs/` é deste projeto: cada arquivo completo, no escopo do produto e em dia com o código. Mas
  nenhum deles define padrão, organização, estrutura ou arquitetura; isso é do `maiyu-pattern`, e
  em conflito a régua vence (`_standards/documentation.md`, "Quem manda em quê").

## Antes de qualquer tarefa

1. `docs/MEMORY.md`: onde o trabalho parou.
2. `docs/TASKS.md`: o que está em andamento e o que vem depois.
3. O que a tarefa pede, pela tabela de `_standards/documentation.md` §4 (PRD, USER-FLOWS, DESIGN, ENV…).
4. O padrão da casa: `_standards/` e `_doc-lib/`, na ordem de `maiyu-standards`.
5. Tarefa num dos apps: `backend/AGENTS.md` ou `frontend/AGENTS.md`, com o ponteiro de cada assunto.

**A `_doc-lib/` é contrato, obrigatório antes de toda decisão e de toda implementação.** Ler o
`.md` não basta: ache a entrada do assunto em `_doc-lib/<lib>.md` e **abra o link oficial dela**
(`[markdown]` primeiro, senão `[doc]`), lendo a seção que responde à decisão. A entrada é o índice; a
página é o contrato. Decisão sem a página aberta é decisão sem base. Cite a página (`_doc-lib/<lib>.md#<entrada>`
+ URL) no commit, no PR ou no comentário de "por quê". Página que não abre: escreva "página oficial
não conferida" ao lado da decisão e não trate o resumo como contrato.

Leia pela seção (`grep -n '^## ' docs/<ARQ>.md`), não o arquivo inteiro.

| Quando | Onde |
|---|---|
| rota, permissão ou erro de um endpoint | `backend/openapi.json` (gerado) |
| tabelas de dados em Mongo ou Postgres | `docs/ARCHITECTURE.md` §5.1 |
| auth, permissão, dado pessoal, upload, storage | `docs/SECURITY.md` |
| variável de ambiente, deploy (Coolify, Docker Hub) | `docs/ENV.md`, `docs/ARCHITECTURE.md` |
| teste, banco de teste, Node 24 | `docs/TEST-PLAN.md` |
| escolha difícil de desfazer | `docs/DECISIONS.md` antes, para não reabrir o que já foi decidido |

## Ao terminar

No mesmo commit da mudança (`_standards/documentation.md` §5):

- status em `docs/TASKS.md`;
- "Parou em" e "Próximos passos" em `docs/MEMORY.md`;
- `docs/ENV.md` + `.env.example` se mexeu em variável;
- `docs/DECISIONS.md` se decidiu algo difícil de desfazer;
- `docs/CHANGELOG.md` em `[Não lançado]` se o usuário percebe a mudança.

## Não toque sem perguntar

Lista completa em `docs/RULES.md` §2.
