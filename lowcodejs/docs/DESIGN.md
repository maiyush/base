# Design system

**LowCodeJS** · denso, sóbrio, previsível

> Registra a **decisão**: que valor, por quê, onde usar. O valor que o código lê mora no tema
> (`frontend/src/styles.css`, `frontend/components.json`); componente usa token semântico,
> nunca hex nem valor arbitrário em classe (`_standards/frontend.md` §6). Token mudou aqui, muda
> no tema no mesmo commit. Os anti-padrões que valem para todo projeto estão em
> `_standards/frontend.md` §10.8; aqui só se aponta. Valores lidos do código em 2026-10-14.

## 1. Visão geral

- Direção: painel de trabalho para quem monta e opera tabelas, formulários e fluxos o dia
  inteiro. Superfícies brancas ou carvão, separação por borda fina, azul como cor de ação,
  laranja só como acento de marca.
- Modo dominante: Operar. Login, cadastro e Setup usam o `AuthShell` com painel de marca
  (`components/common/auth-shell/brand-panel.tsx`), o único lugar com gradiente e ambiente.
- Tema: claro, escuro ou sistema. A escolha mora no cookie `theme` (`SameSite=Lax`, `Path=/`, um
  ano, sem `HttpOnly` porque o navegador escreve), lido no SSR (`lib/theme-cookie.ts`): o `<html>`
  já sai com `.dark` ou `.light` e não pisca. Sem cookie, segue o sistema pelo CSS: a variante
  `dark` de `styles.css` vale para `.dark` e, sem `.light`, para `prefers-color-scheme: dark`, e os
  tokens escuros são declarados uma vez por `@variant dark` (DECISIONS #46).
- Base: shadcn estilo `base-nova` sobre Base UI, cor base `zinc`, variáveis CSS, sem prefixo
  (`components.json`); Tailwind CSS 4 com `@theme inline` em `styles.css`, plugin
  `@tailwindcss/typography`, `tw-animate-css` e `shadcn/tailwind.css`.

## 2. Cores

Componente consome só o semântico (`bg-primary`, `text-muted-foreground`); o `.dark` redefine só
o semântico. Valores em `oklch`, como estão em `styles.css`.

`styles.css` é o template `default`. Um template (`templates/<id>/theme.css`) só **sobrescreve
tokens que já existem** aqui, nunca declara classe, e o teste `src/lib/template-tokens.test.ts`
mantém o `:root` e o bloco `@variant dark` de `styles.css` iguais aos de `templates/default/theme.css`:
mexeu num, mexe no outro. Quem não escolheu tema segue o do sistema (nem `.dark` nem `.light`
no `<html>`): o backend serve também o bloco `.dark` do template sob `prefers-color-scheme: dark`,
senão o claro do template (mais específico que o `:root`) esconderia o escuro de `styles.css`.
O ajuste fino do MASTER (cor primária, raio, fonte) entra por cima como `html:root[data-template]`
(e as variantes `.dark` e do sistema), com o texto sobre a cor calculado por contraste (WCAG).

Templates da instalação: `default`, `corporate` e dez adaptados do tweakcn (`modern-minimal`,
`violet-bloom`, `caffeine`, `argila`, `monocromo`, `esmeralda`, `ocean-breeze`, `nature`,
`cosmic-night`, `elegant-luxury`; origem e regra de conversão em `templates/README.md`). Todo
template declara os mesmos tokens do `default` e passa AA (4,5:1) nos pares de texto sobre fundo,
no claro e no escuro; `template-tokens.test.ts` cobra os dois.

| Token semântico | Claro | Escuro | Papel |
|---|---|---|---|
| `primary` | `oklch(0.402 0.179 261.6)` | `oklch(0.7 0.15 261.6)` | ação principal; no escuro é clareado para 7,4:1 sobre o fundo |
| `primary-foreground` | `oklch(0.97 0.014 254.604)` | `oklch(0.16 0.05 262)` | texto sobre `primary` |
| `secondary` | `oklch(0.967 0.001 286.375)` | `oklch(0.274 0.006 286.033)` | ação secundária |
| `secondary-foreground` | `oklch(0.21 0.006 285.885)` | `oklch(0.92 0.004 286.32)` | texto sobre `secondary` |
| `muted` | `oklch(0.967 0.001 286.375)` | `oklch(0.274 0.006 286.033)` | fundo de bloco de apoio, chip neutro |
| `muted-foreground` | `oklch(0.54 0.016 285.938)` | `oklch(0.705 0.015 286.067)` | texto de apoio, legenda, placeholder |
| `accent` | `oklch(0.967 0.001 286.375)` | `oklch(0.274 0.006 286.033)` | hover de item de menu e de linha |
| `accent-foreground` | `oklch(0.21 0.006 285.885)` | `oklch(0.92 0.004 286.32)` | texto sobre `accent` |
| `success` | `oklch(0.5 0.13 155)` | `oklch(0.72 0.16 155)` | concluído, salvo, ativo |
| `success-foreground` | `oklch(0.98 0.02 155)` | `oklch(0.15 0.04 155)` | texto sobre `success` |
| `warning` | `oklch(0.78 0.14 78)` | `oklch(0.82 0.14 78)` | atenção que não bloqueia |
| `warning-foreground` | `oklch(0.25 0.08 80)` | `oklch(0.2 0.06 80)` | texto sobre `warning` |
| `warning-text` | `oklch(0.25 0.08 80)` | `oklch(0.82 0.14 78)` | texto de aviso sobre fundo neutro, um token para os dois temas |
| `info` | `oklch(0.402 0.179 261.6)` | `oklch(0.623 0.214 259.815)` | informação neutra (Badge e Alert `info`) |
| `info-foreground` | `oklch(0.97 0.014 260)` | `oklch(0.16 0.05 262)` | texto sobre `info` |
| `destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` | erro e ação que apaga |
| `link` | `oklch(0.546 0.245 262.881)` | `oklch(0.707 0.165 254.624)` | texto de link: 5,2:1 (claro) e 7,6:1 (escuro) sobre o fundo |
| `background` | `oklch(1 0 0)` | `oklch(0.141 0.005 285.823)` | fundo da página |
| `foreground` | `oklch(0.141 0.005 285.823)` | `oklch(0.92 0.004 286.32)` | texto principal |
| `card` / `popover` | `oklch(1 0 0)` | `oklch(0.21 0.006 285.885)` | superfície de card, popover e menu |
| `card-foreground` / `popover-foreground` | `oklch(0.141 0.005 285.823)` | `oklch(0.92 0.004 286.32)` | texto nessas superfícies |
| `surface-raised` | `oklch(1 0 0)` | `oklch(0.21 0.006 285.885)` | superfície elevada; no claro a elevação vem da sombra |
| `surface-sunken` | `oklch(0.965 0.004 285)` | `oklch(0.11 0.005 285.8)` | área rebaixada (trilho, fundo de editor) |
| `surface-invert` | `oklch(0.22 0.02 261.6)` | `oklch(0.93 0.004 286)` | bloco de polaridade invertida; texto em cima usa `background` |
| `border` | `oklch(0.92 0.004 286.32)` | `oklch(0.27 0.006 286.033)` | borda de card, tabela, separador |
| `input` | `oklch(0.92 0.004 286.32)` | `oklch(0.32 0.006 286.033)` | borda de campo |
| `ring` | `oklch(0.708 0 0)` | `oklch(0.556 0 0)` | anel de foco (usado a 50%) |
| `sidebar` | `oklch(0.985 0 0)` | `oklch(0.21 0.006 285.885)` | fundo da sidebar |
| `sidebar-primary` | `oklch(0.546 0.245 262.881)` | `oklch(0.623 0.214 259.815)` | item ativo da sidebar |
| `sidebar-primary-foreground` | `oklch(0.97 0.014 254.604)` | `oklch(0.16 0.05 262)` | texto do item ativo (5,2:1 no escuro) |
| `sidebar-accent` / `-foreground` / `-border` / `-ring` | iguais a `accent`, `accent-foreground`, `border`, `ring` | `border` escuro é `oklch(1 0 0 / 10%)`, `ring` `oklch(0.439 0 0)` | hover, divisória e foco da sidebar |
| `chart-1` a `chart-5` | `oklch(0.809 0.105 251.813)`, `oklch(0.623 0.214 259.815)`, `oklch(0.546 0.245 262.881)`, `oklch(0.488 0.243 264.376)`, `oklch(0.424 0.199 265.638)` | iguais | série de gráfico (Recharts), escala de azul |

Cores de marca (fixas, sem variação de tema, definidas no `@theme inline`): `brand-blue`
`oklch(0.402 0.179 261.6)`, `brand-blue-mid` `oklch(0.393 0.163 260.6)`, `brand-blue-dark`
`oklch(0.367 0.132 260.1)`, `brand-blue-soft` `oklch(0.94 0.035 260)`, `brand-orange`
`oklch(0.791 0.152 67.9)`, `brand-orange-light` `oklch(0.786 0.142 64.1)`, `brand-orange-soft`
`oklch(0.96 0.045 75)`. Uso: `.bg-brand-gradient` e `.text-brand-gradient` (azul para laranja,
135°), `.bg-ambient-warm`/`-cool`, `.bezel-*`. Ficam no painel de marca e em telas públicas.

Contraste conferido (AA): as razões citadas acima estão nos comentários de `styles.css`
(`primary`, `link`, `sidebar-primary-foreground` no escuro). Conferência completa dos dois
temas em todo estado: não registrada.

## 3. Tipografia

Família: pilha do sistema, sem webfont. `--font-geist-sans` =
`-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell',
'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif`; `--font-geist-mono` =
`source-code-pro, Menlo, Monaco, Consolas, 'Courier New', monospace`. O nome "geist" é herança:
a fonte Geist não é carregada. `--font-heading` = `--font-sans`. Antialiasing ligado no `body`.

A escala padrão do Tailwind vale para o resto; fora dela, `--text-*` por papel no `@theme`
(`styles.css`), que o `cn` conhece (`extendTailwindMerge`): `text-glyph` (0,5rem, marcador do
Gantt), `text-meta` (0,625rem, contador, chip, rótulo de calendário e quadro), `text-caption`
(0,6875rem, legenda curta) e `text-body-sm` (0,8125rem, texto da marca e do upload). Os títulos são
seis `@utility`.

| Papel | Utilidade | Tamanho / altura | Peso | Onde |
|---|---|---|---|---|
| Display | `heading-display` | `text-4xl` até `xl:text-7xl`, `leading-[1.05]` | bold | painel de marca e telas públicas |
| Título de seção | `heading-section` | `text-3xl` até `lg:text-5xl`, `leading-[1.1]` | bold | página pública |
| Subseção | `heading-subsection` | `text-xl md:text-2xl`, `leading-tight` | semibold | título de tela |
| Título de card | `heading-card` | `text-lg`, `leading-snug` | semibold | cabeçalho de card e de dialog |
| Destaque | `text-lead` | `text-lg md:text-xl`, `leading-relaxed`, `muted-foreground` | regular | subtítulo |
| Rótulo superior | `text-eyebrow` | `text-xs`, caixa alta, `tracking-[0.18em]` | medium | sobretítulo |
| Corpo de controle | `text-sm` | 0,875rem | medium em botão | botão, input, célula (Button `default` e `lg`) |
| Legenda | `text-xs` | 0,75rem | regular | indicador de auto-save, metadado |

Valor arbitrário que sobra: `text-[0.8rem]` no Button `sm`, no Toggle e no Calendar, que vêm assim
do registry do shadcn.

Prosa longa (página de menu, campo de texto rico) usa `prose` do `@tailwindcss/typography`.

## 4. Layout

- Breakpoints: os padrões do Tailwind; o JS usa `MOBILE_BREAKPOINT = 768`,
  `TABLET_BREAKPOINT = 1024` e `DESKTOP_BREAKPOINT = 1280` (`hooks/use-mobile.ts`). Abaixo de
  1024 a sidebar vira sheet.
- Casca: `SidebarProvider` + `Sidebar` + `SidebarInset` com `Header` (`_private/layout.tsx`).
  Telas de lista usam `ListShell` (cabeçalho, corpo rolável, rodapé de paginação); abaixo de
  `md` a página inteira rola, e abaixo de `sm` a tabela vira cartões (`table-mobile-cards.tsx`).
  Tabela que não passa pelo `DataTable` rola na horizontal dentro do próprio contêiner, nunca a
  página.
- Peça que mora dentro de um card ou de uma coluna (card do kanban, por exemplo) se adapta pela
  largura do contêiner, não da tela: `@container` no bloco e `@xs:` nas classes.
- Diálogo grande (card do kanban) ocupa a tela inteira abaixo de `sm`.
- Escala de espaço: a padrão do Tailwind (`--spacing` 0,25rem); densidade compacta nas telas de
  operação (gaps de `0.5rem` a `1rem`), como o estilo do shadcn.
- Tamanhos: largura e altura fixas em px ou rem saem da escala de espaço (`w-85` = 340px,
  `max-w-55` = 220px) e porcentagem sai em fração (`max-w-17/20`). Os de viewport que se
  repetem são token no `@theme`, por papel: `min-h-page-state` (80vh, tela de erro, 404 e
  carregando), `h-dialog`/`max-h-dialog` (85vh), `h-panel`/`max-h-panel` (60vh, canvas e lista
  alta), `h-panel-lg`/`max-h-panel-lg` (70vh), `max-w-dialog-wide` (85vw) e `max-w-dialog-full`
  (95vw). O caso único de viewport ou `calc` fica como valor arbitrário, que é o que a doc do
  Tailwind indica para ele (_doc-lib/tailwindcss.md#adding-custom-styles). Sem cor hex em
  classe.
- Sem rolagem horizontal da página a 320 px: meta. Tabela larga rola dentro do próprio
  contêiner (`.kanban-scroll`, `scrollbar-thin`).

## 5. Elevação e camadas

- Separação por borda de 1px (`border`, `input`); sombra é rara.
- Sombras: `shadow-xs` do shadcn em controles; `.shadow-soft` e `.shadow-soft-lg` (sombra tingida
  de `primary`, de 4% a 22%) para card elevado no tema claro, onde `surface-raised` é igual ao fundo.
- z-index: escala nomeada no `@theme` (`--z-index-*`, utilitário `z-<nome>`), registrada no `cn`
  para o `tailwind-merge` resolver conflito.

  | Camada | Valor | Uso |
  |---|---|---|
  | `cover` | 1 | dentro do componente: capa clicável do cartão, setas do Gantt, texto sobre a barra de progresso |
  | `raised` | 2 | dentro do componente: conteúdo e controle acima da capa, alças, linha de hoje, evento do calendário |
  | `lifted` | 3 | dentro do componente: item em arraste e prévia do arraste |
  | `dropdown` | 10 | menu que abre na página, sem portal |
  | `sticky` | 20 | cabeçalho e barra grudados no rolar (tabela, Gantt, agenda, configurações, ações em lote) |
  | `overlay` | 40 | camada sobre a tela: gaveta do fórum no celular, alvo de soltar arquivo, botão de imprimir |
  | `modal` | 50 | popups do shadcn em `ui/` (dialog, sheet, popover, select, menu), que seguem o registry |
  | `toast` | 60 | aviso |
  | `tooltip` | 70 | dica e link de pular para o conteúdo |

  Número cru (`z-10`) ou arbitrário (`z-[60]`) fora de `ui/` é desvio.

## 6. Formas

- `--radius: 0.45rem`. Derivados: `--radius-sm` = `radius - 4px`, `--radius-md` =
  `radius - 2px`, `--radius-lg` = `radius`, `--radius-xl` = `radius + 4px`, `--radius-4xl` =
  `radius × 2.6` (badge, dialog e sheet do catálogo Base UI).
- Card e bloco estrutural usam `lg`; botão e input usam `md`, e os tamanhos `xs`/`sm` do Button
  limitam a `min(var(--radius-md), 10px|12px)`.

## 7. Componentes

`components/ui/` (shadcn `base-nova` sobre `@base-ui/react`) e o kit
`components/common/` (`_standards/frontend.md` §8). Variantes vêm do `cva` de cada arquivo.

### 7.1 Primitivos de `components/ui/` com variante

| Componente | Variantes | Tamanhos | Regra |
|---|---|---|---|
| Button | `default`, `outline`, `secondary`, `ghost`, `destructive`, `link` | `default` (h-8), `xs` (h-6), `sm` (h-7), `lg` (h-9), `icon`, `icon-xs`, `icon-sm` | um `default` por área; `destructive` (fundo `destructive/10`, texto `destructive`) só na ação que apaga; "Cancelar" é `outline` ou `ghost` |
| Badge | `default`, `secondary`, `destructive`, `outline`, `ghost`, `link`, `success`, `warning`, `info` | | status sempre com rótulo; cor nunca sozinha |
| Alert | `default`, `destructive`, `success`, `warning`, `info` | | aviso em bloco dentro da tela |

Toda linha de `ui/` que diverge do registry `base-nova` leva a marca `// casa:` com o motivo, para
reaplicar a mudança quando o componente vier de novo do registry (comparado com `shadcn add
<nome> --dry-run --view` em 2026-10-23). Três tipos de marca:

- regra da casa: `Merge` no lugar de `&`, sem ternário, sem `as`, rótulo traduzido (`m.*()`),
  `transition` no lugar de `transition-all`, `motion-reduce`, `aria-invalid` vindo do `Field`;
- comportamento da casa, com o motivo (Escape que não apaga o valor do combobox, Tab preso no
  Dialog e no Sheet, cookie da sidebar lido de volta, cores do `success`/`warning`/`info`);
- "older registry …; resync needs a browser check": classe de uma versão anterior do registry
  (alert, field, input, input-group, empty, pagination, toggle, toggle-group, partes do combobox e do
  chart). Trazer a versão atual muda o visual e pede conferir no navegador.

`radio-group` e `table` voltaram ao registry atual (o `radio-group` era escrito à mão quando o
registry não era alcançável; o `table` perdeu o `translate-y-[2px]` do checkbox, que o registry
tirou). `number-field`, `move-buttons` e as chips reordenáveis do combobox não vêm do registry e
moram no kit comum (`NumberField`, `MoveButtons`, `SortableChips`).

Demais primitivos presentes: accordion, alert-dialog, aspect-ratio, attachment, avatar,
breadcrumb, bubble, button-group, calendar, card, chart, checkbox, collapsible, combobox, command,
context-menu, dialog, dropdown-menu, empty, field, input, input-group, input-otp, item, kbd,
label, marker, message, message-scroller, pagination, popover, progress, radio-group, resizable,
scroll-area, select, separator, sheet, sidebar, skeleton, sonner, spinner, switch, table, tabs,
textarea, toggle, toggle-group, tooltip.

### 7.2 Kit `components/common/`

| Componente | Partes / variantes | Estados | Regra |
|---|---|---|---|
| `PageShell`, `PageHeader` | `PageShellHeader`, `PageShellContent`, `PageShellFooter`, `PageHeaderBack`, `PageHeaderTitle` | | casco de tela de detalhe: seta de voltar e título |
| `ListShell` | `Header`, `Heading`, `Title`, `Description`, `Actions`, `FilterTrigger`, `ColumnToggle`, `Body`, `Footer` | rolagem da página abaixo de `md` | toda listagem |
| `FormShell` | `Header`, `Title`, `Content`, `Form`, `Footer`, `Submit`, `Discard`; `useFormShellBack` | enviando (Submit desabilitado), descartar | sair do form navega com `replace` |
| `SubmitButton` | | enviando (spinner e travado) | todo envio de formulário: `type="submit"`, sem duplo envio |
| `Table` (`table/`) | `TableColumnHeader`, `TableColumnToggle`, `TableDraggableHeader`, `TablePagination`, `TableCellText`, `TableMobileCards`, `TableSkeleton`, `TableEmpty` | carregando (skeleton), vazio (ícone, título, descrição, ação) | grade das listagens; vira cartões no celular |
| `Filters` (`list-shell/filters/`) | `FilterTrigger`, `FilterSidebar`, `FilterFields`, `FilterPanelFields` | badge com contagem | filtro na URL; peça interna do `ListShell` |
| `BulkActionBar` (`bulk-archive/`) | uma parte por ação; cada uma decide se aparece | com seleção | arquivar, restaurar e remover em lote |
| `RowActions` | gatilho "...", título "Ações", itens | | menu da linha; o clique não chega à linha |
| `ConfirmDialog` | `Header`, `Media`, `Title`, `Description`, `Footer`, `Cancel`, `Confirm`; `createConfirmHandle` | botão `destructive` ou `default` | AlertDialog; a mutation é do chamador; abre por `ref` ou por handle sem gatilho |
| `ActionDialog` | | pendente | confirmação cuja ação o próprio dialog executa |
| `PermanentDeleteConfirmDialog` | captcha "Quanto é a + b?" (`use-math-captcha`) | Confirmar só com a resposta certa | exclusão permanente |
| `TrashButton`, `TrashConfirms` | | "Ver lixeira" alterna `trashed` | lixeira das listas |
| `RouteStatus` | `RoutePending`, `RouteError`, `AccessDenied`, `RestrictedEmpty`, `LoadError` | carregando, erro, sem permissão | estado de rota (seção 8) |
| `NotFoundPage` | | 404 | `notFoundComponent` padrão do roteador e das rotas de detalhe |
| `EmptyState` | `EmptyStateTitle`, `EmptyStateDescription`, `EmptyStateActions`, `EmptyStateAction`; `reason` `first-use`/`no-match`/`restricted` | vazio por motivo | sobre `ui/empty`; base de `TableEmpty`, `AccessDenied` e `NotFoundPage` |
| `OptionCombobox` | `toOptions`; `ComboboxLoadMore`, `ComboboxPending`, `RowLookupOptions`, `HiddenChipsCount` | carregando, carregando mais | combobox de valor único sobre lista em memória e as peças do paginado |
| `Picture` | `position` `lcp`/`top`/`fold` | | toda `<img>` com `width`, `height` e `alt` (o conteúdo rico, sem caixa fixa, fica de fora) |
| `ImageField` | | enviando (registra no `uploading-context`) | uma imagem, enviada na escolha, dentro de `AppField` |
| `AutoSaveStatusIndicator` (`dynamic-table/`) | status `idle`, `saving`, `saved`, `draft`, `incomplete`, `unsaved`, `error` | "Novo registro", "Sem alterações", "Salvando...", "Salvo há N", "Alterações não salvas", "Rascunho: campos obrigatórios faltando", "Falha ao salvar" | formulário de registro com auto-save |
| `DynamicTable` | `base`, `rich`, `table-config`, `table-selectors` | | célula e configuração da grade dinâmica |
| `MultiFileUpload` | `FileUpload` (`size` `default`/`sm`; progresso `linear`/`circular`/`fill`), `FileUploadWithStorage`, menu de anexo | `idle`, `uploading`, `error`, `success` | upload em partes |
| `Datepicker` | | | data com `react-day-picker` e `date-fns` |
| `RichEditor` | `Editor` (`variant` `default`/`compact`; modos `rich`, `markdown`, `html`, `preview`), `EditorToolbar`, `EditorBubble`, `EditorCharCount`, `EditorModeTabs`; grava o JSON do Tiptap | | texto rico (seção 7.3) |
| `RichText` | `RichText` (`components/common/rich-text/`): JSON do editor ou Markdown de fora, por `renderToReactElement`, sem `innerHTML` | | leitura de texto rico e resposta do chat |
| `Selectors` | `FieldCombobox`, `GroupCombobox`, `MenuCombobox` (sobre `OptionCombobox`), `GroupMultiSelect`, `PermissionBindingSelect`, `UserMultiSelect` | carregando mais | escolha de registro do sistema |
| `TreeEditor` | `TreeList`, `TreeNode`, `AddNodeForm`, `InlineEditorForm` | edição inline | árvore de categorias |
| `DescriptionList`, `MetaRow` | `JsonBlock`, `DetailSkeleton` | | pares rótulo/valor no detalhe |
| `StatCard` | | | linha compacta com ícone e número (log de erros) |
| `SwitchCard` | | ligado/desligado | o card inteiro é o `label` do switch |
| `SecretInput` | | mostrar/ocultar | chave e token |
| `InputPassword` | cadeado na frente | mostrar/ocultar | senha da autenticação e do setup |
| `DisabledReason` | | | tooltip com o motivo de um botão desabilitado |
| `CsvDropdown`, `ExportCsvButton`, `CsvImportResult` | | | importar e exportar CSV |
| `TruncatedText` | | | texto cortado com título |
| `NumberField` | `NumberFieldInput` | inválido (do `Field`) | número sobre o `NumberField` do Base UI (não vem do registry) |
| `MoveButtons` | `axis` `vertical`/`horizontal` | ponta desligada | "mover" por clique, alternativa ao arraste (dnd kit) |
| `SortableChips` | `SortableChip`; cor e rótulo editáveis por chip | arrastando | chips reordenáveis (opções de DROPDOWN) |
| `ExtensionSlot`, `ExtensionEntryPage` | | | ponto de montagem de plugin e página de módulo |
| `AuthShell`, `BrandPanel` | | | casco de login, cadastro e Setup |
| `Layout` | `Header` (com a `InputSearch` da busca), `Sidebar`, `Profile`, `WorkspaceSwitcher`, `NotificationBell`, `GlobalSearch`, `ThemeToggle`, `Logo`, `LoginButton` | anônimo (sem sidebar) e logado | casca do app |

Fora do kit, na pasta da dona (servem uma rota só): `PendingToast` em `routes/-components/` (do
`__root`) e os gráficos do painel (`MetricCard`, `ChartTables`, `ChartUsers`, skeletons) em
`extensions/apps/modules/dashboard/widgets/`.

Dialog e Sheet seguem `dialog-pattern` e `sheet-pattern`. Toast é `sonner`, montado uma vez na
raiz, no canto inferior esquerdo (no topo cobria as ações do cabeçalho e as abas da sheet; embaixo
à direita, o "Salvar" do rodapé da sheet).

### 7.3 Ícones, datas e editor rico

- **Ícones:** `@phosphor-icons/react` 2.1 (`components.json` `iconLibrary: "phosphor"`), 248
  importações, peso `regular` em todo lugar (nenhum `weight=` no código) e sem
  `IconContext.Provider`. A biblioteca oferece os pesos thin, light, regular, bold, fill e
  duotone e define padrão por `IconContext.Provider`
  (https://github.com/phosphor-icons/react). Nenhuma segunda família de ícones.
- **Datas:** `date-fns` 4.4 com `date-fns/locale` (pt-BR) para formatar; `react-day-picker`
  10 no calendário (`ui/calendar.tsx`, `common/datepicker`). Formatos em uso: `dd/MM/yyyy`,
  `HH:mm`, `dd/MM HH:mm`, `dd/MM/yyyy HH:mm`, `d MMM`, `EEE`, `yyyy-MM`. O campo de data do
  registro usa o formato configurado no campo. Referência: https://date-fns.org/docs/I18n.
- **Editor rico:** Tiptap 3.32 (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`,
  extensões character-count, color, highlight, image, link, mention, placeholder, table,
  text-align, text-style, underline, `@tiptap/markdown`, `@tiptap/suggestion`), montado por
  `useEditor` e `EditorContent` (https://tiptap.dev/docs/editor/getting-started/install/react).
  Quatro modos (rich, markdown, html, preview), menções, imagem com alinhamento e tabela.
  Estilo em `rich-editor/editor.css`; variante `compact` em `.editor-compact` no `styles.css`.

## 8. Estados de tela

| Estado | Como aparece |
|---|---|
| Carregando | rota: `RoutePending` (spinner e "Carregando...", `defaultPendingMs: 0`); lista: `TableSkeleton`; detalhe: `DetailSkeleton`; painel: skeletons de `extensions/apps/modules/dashboard/widgets/`; botão que enviou: `Spinner` |
| Vazio | `EmptyState` por motivo; na lista, `TableEmpty`: ícone, título, descrição e ação de criar; lixeira e notificações têm textos próprios |
| Erro | `RouteError` "Algo deu errado" com "Tentar Novamente" (refaz os loaders); `LoadError` "Houve um problema ao carregar dados" para bloco; erro de um bloco fica no `ErrorBoundary` do layout |
| Sem permissão | `AccessDenied` "Acesso negado" / "Você não tem permissão para acessar esta página."; tabela privada mostra "Esta tabela é privada." |
| Não encontrado | `NotFoundPage` "Página não encontrada" com "Voltar ao início" |
| Sucesso | toast `sonner` curto com o verbo no particípio ("Tabela criada", "Usuário atualizado") |

Ilustração de estado vazio: sem ilustração; ícone Phosphor.

## 9. Movimento

- Tokens `--animate-*` no `@theme`: `fade-in` 0,5s ease-out, `slide-up` e `slide-up-fade`
  0,5s ease-out, `rise-in` 0,7s `cubic-bezier(0.16, 1, 0.3, 1)`, `pulse-soft` 2,4s,
  `pulse-dot` 2s, `float` 6s. Classes: `.animate-shimmer` (skeleton), `.animate-pop` 0,45s,
  `.animate-marquee`, `.stagger-children` (atraso por filho, até 8), `.ease-premium`.
- Curva de ênfase: `cubic-bezier(0.16, 1, 0.3, 1)`. Não há tokens `--ease-*`.
- Popups do Base UI animam por `data-starting-style` e `data-ending-style`.
- `prefers-reduced-motion: reduce`: regra global zera duração de animação e transição em `*`.
  Desvio da régua, que pede manter opacidade e feedback e tirar só deslocamento
  (`motion-reduce:`/`motion-safe:`).

## 10. Acessibilidade

- Meta: WCAG 2.1 AA.
- Foco: `outline-ring/50` em todo elemento (`@layer base`) e `focus-visible:ring-3
  ring-ring/50` no Button; `destructive` troca o anel por `destructive/20` (claro) e `/40`
  (escuro).
- Alvo de toque: o Button e o Toggle mantêm o desenho (`default` 32 px, `xs` 24 px) e ganham
  área de toque de 44×44 px por `::after` invisível, centrado e nunca menor que o controle
  (`lib/touch-target.ts`, DECISIONS #47) *(opinião da casa; AA não exige)*. Item de lista
  empilhado (menu, sidebar) fica sem: a área invadiria o vizinho. Campo (`Input`, `InputGroup`,
  `SelectTrigger`) não tem `::after`: em tela de toque (`pointer-coarse`) ele mesmo passa a
  44 px, e com mouse continua com 32 px.
- Ícone: Phosphor, uma família, peso `regular`; botão só de ícone tem `aria-label` por
  `m.*()`, nos três idiomas (`project.inlang/`).
- Autofill do navegador respeita o tema (regra global em `styles.css`).
- Logo em prévia sobre `bg-checker-light`/`bg-checker-dark` para mostrar transparência.

## 11. Fazer / não fazer

| Fazer | Não fazer |
|---|---|
| Texto de aviso com `text-warning-text` | `text-warning-foreground dark:text-warning` em cada tela |
| Link com `text-link` | `text-primary` como cor de texto no escuro |
| Superfície invertida com `bg-surface-invert text-background` | superfície escura sobre fundo escuro |
| Elevação no claro com `.shadow-soft` | trocar cor de fundo para simular elevação no claro |
| Gradiente de marca só no `AuthShell` e em página pública | gradiente em tela de operação |
| Status com Badge `success`/`warning`/`info`/`destructive` e rótulo | cor de status sem texto |

## 12. Referências

> Referência é direção, não cópia (`frontend.md` §6.4). Cada linha diz o que se tirou dela.

| Referência | Onde | O que se tirou | Data |
|---|---|---|---|
| shadcn/ui, estilo `base-nova` | https://ui.shadcn.com | primitivos, tokens semânticos, densidade compacta, raio aninhado (card `lg`, controle `md`) | 2026-10-14 |
| `DESIGN.md` da raiz | repositório | direção (borda antes de sombra, `text-sm` nos controles, oklch) | 2026-10-14 |

Componentes trazidos de fora, com licença:

Não se aplica: nenhum componente de 21st.dev ou React Bits no kit; os de `components/ui/` vêm do
registry do shadcn (MIT).
