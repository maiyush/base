# LowCodeJS: backend

API Fastify 5 com `fastify-decorators` e driver `mongodb` sem ODM, no perfil
Fastify da régua. O `CLAUDE.md` ao lado só contém `@AGENTS.md`.

## Antes de mexer

| Quando                                                                                                                                            | Onde                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| qualquer tarefa no backend                                                                                                                        | `../AGENTS.md`, depois `../_standards/architecture.md` §3, `backend.md` e `backend-fastify.md` |
| regra deste projeto (autorização, escopo, `RowStore`, validator, DI, OpenAPI, recusa de escrita, cookie, log, CSRF, segredo, extensão, migration) | `../docs/RULES.md` §3                                                                          |
| o que ainda foge da árvore da régua (a correção está lá)                                                                                          | `../docs/TASKS.md`, Fase 15                                                                    |
| endpoint, permissão ou erro de uma rota                                                                                                           | `openapi.json` (gerado)                                                                        |
| escolha difícil de desfazer                                                                                                                       | `../docs/DECISIONS.md`                                                                         |
| auth, escopo de tenant, upload, segredo                                                                                                           | `../docs/SECURITY.md`                                                                          |
| teste e banco de teste                                                                                                                            | `../docs/TEST-PLAN.md`                                                                         |
| o porquê de uma regra no código                                                                                                                   | o comentário ao lado dela                                                                      |
| export de tabelas com anexos (zip, `POST /tools/export-table/archive`)                                                                            | `app/extensions/core/tools/tables-import-export/`, `../docs/TASKS.md` 2.26                     |
