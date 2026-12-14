# Documento de requisitos

**LowCodeJS** · plataforma low-code para montar aplicações com tabelas dinâmicas, formulários,
dashboards e automações

| Versão | Status | Data | Dono do produto | Meta |
|---|---|---|---|---|
| 1.0 | Rascunho | 2026-10-14 | Jhollyfer Rodrigues | Pergunta em aberto (§8) |

> Escopo é decisão do dono do produto. O agente não altera este arquivo sem pedido; viu
> contradição entre a tarefa e o PRD, pergunta.
>
> Este rascunho só registra o que o código mostra. Problema, público, metas e escopo da versão
> estão em §8 até o dono responder.

## 1. Problema

Pergunta em aberto (§8).

## 2. Para quem

Os papéis que o código já distingue (`shared/src/records/auth.ts`, grupos de sistema). Quem é cada um
no mundo real é pergunta em aberto (§8).

| Perfil | Quem é | O que precisa |
|---|---|---|
| MASTER | dono da instalação, criado no Setup Wizard | configurar a instalação (`/settings`), ambientes, storage, IA |
| ADMINISTRATOR | administrador da instalação | gerir usuários, grupos e tabelas |
| MANAGER | gestor de ambiente | criar e gerir tabelas e menus |
| REGISTERED | usuário cadastrado | ler e escrever registros conforme as permissões da tabela |
| Visitante | sem conta | preencher formulário público e ler página pública |

## 3. Objetivos

Pergunta em aberto (§8).

## 4. Primeira versão (MVP)

O produto já está em produção (`net.labic.dev.br`). O que existe, pelo código:

| # | Funcionalidade | Para quem | Fluxo |
|---|---|---|---|
| 1 | Setup Wizard (conta MASTER, banco das tabelas de dados, storage, e-mail) | MASTER | `USER-FLOWS.md` |
| 2 | Tabelas dinâmicas com campos configuráveis, em Mongo ou Postgres | MANAGER, ADMINISTRATOR | `USER-FLOWS.md` |
| 3 | Registros com visões de lista, kanban, calendário, galeria, fórum e formulário | todos | `USER-FLOWS.md` |
| 4 | Usuários, grupos com permissão por área e por tabela, ambientes | ADMINISTRATOR, MASTER | `USER-FLOWS.md` |
| 5 | Extensões (plugins, módulos, ferramentas) ligadas por ambiente | MASTER | `USER-FLOWS.md` |
| 6 | Assistente de IA (chat com ferramentas MCP) | usuários com a capacidade | `USER-FLOWS.md` |

## 5. Fica de fora (nesta versão)

Pergunta em aberto (§8).

## 6. Requisitos não funcionais

| Tema | Requisito |
|---|---|
| Desempenho | Pergunta em aberto (§8) |
| Disponibilidade | Pergunta em aberto (§8) |
| Acessibilidade | WCAG 2.1 AA (régua da casa) |
| Dispositivos | Pergunta em aberto (§8) |
| Dados pessoais | conta (nome, e-mail, senha com hash) e o que cada tabela guardar; detalhe em `SECURITY.md` |

## 7. Métricas de sucesso

Pergunta em aberto (§8).

## 8. Perguntas em aberto

- [ ] Qual problema o LowCodeJS resolve, e para quem (organização, público-alvo)? (responde: dono)
- [ ] Metas mensuráveis desta fase? (responde: dono)
- [ ] O que fica de fora da versão atual? (responde: dono)
- [ ] Desempenho, disponibilidade e dispositivos esperados? (responde: dono)
- [ ] Métricas de sucesso e como medir? (responde: dono)
- [ ] Contato de segurança para relato de vulnerabilidade? (responde: dono)
- [ ] Ambientes de produção além de `net.labic.dev.br`, e o que a plataforma (Coolify) faz fora do repositório? (responde: dono)
- [x] SEC-9: o cadastro livre responde neutro, sem revelar conta (`DECISIONS.md` #14).
- [ ] Storage: o driver local (`_storage/`, padrão sem S3/R2) também fica proibido em produção, ou só o MinIO? (responde: dono)
- [ ] Como se rotaciona cada segredo, em especial `PASSWORDS_ENCRYPTION_KEY`, que não tem rotação no código? (responde: dono)
- [ ] A credencial Mailtrap que ficou no histórico do git já foi revogada? (responde: dono)
- [ ] LGPD: base legal, retenção da collection `logs` (sem TTL) e exclusão ou anonimização de usuário? (responde: dono)
- [ ] O projeto adota `_standards/i18n.md`? O frontend hoje não tem biblioteca de i18n. (responde: dono)
- [ ] URLs e bancos de homologação e de produção no Coolify? (responde: dono)
- [ ] O `main.yml` publica `:latest` também no push da `develop`; o esperado é só na `main`? (responde: dono)
- [ ] Tema por cookie lido no servidor, e escala de tipografia e z-index em token (`DESIGN.md`)? (responde: dono)

## Histórico

| Versão | Data | Mudança |
|---|---|---|
| 1.0 | 2026-10-14 | Rascunho a partir do código, com as perguntas ao dono |
