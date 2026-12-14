# Spec: temas do tweakcn

Pedido do dono em 2026-10-28: trazer temas do tweakcn (https://tweakcn.com/community) para o seletor de
Configurações › Aparência. Tarefa 12.13 de `docs/TASKS.md`, decisão #70.

## Escopo

- Dez presets curados do repositório `jnsahaj/tweakcn` (`utils/theme-presets.ts`, Apache-2.0), cada um
  como `templates/<id>/` (`template.json`, `theme.css`, `preview.webp`). A página community estava
  bloqueada na rede da sessão e ficou de fora.
- Fonte de sistema (escolha do dono). Nada de Google Fonts empacotada.
- Prévia nova para todos os templates, inclusive `default` e `corporate`.
- Nenhuma mudança em backend, rota, CSP ou componente: o sistema de templates (12.5–12.8) já lê N pastas.

## Critérios de aceite

1. Os 12 templates carregam no boot sem erro do `TemplateTheme`.
2. Cada template declara o mesmo conjunto de variáveis do `default`, no claro e no `.dark`.
3. Os pares de texto sobre fundo de cada template passam AA (4,5:1) nos dois modos.
4. O axe não acusa violação séria ou crítica em `/settings` com cada template ativo, no claro e no escuro.
