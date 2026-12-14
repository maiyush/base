# Design: temas do tweakcn

## Mapeamento

| tweakcn | `theme.css` |
|---|---|
| `background` … `sidebar-ring`, `chart-1..5` | o mesmo token, convertido para `oklch` |
| `radius` (claro) | `--radius`, só no bloco claro (0 a 1.5rem, `TEMPLATE_RADIUS_RANGE`) |
| `font-sans`, `font-mono` | ignorados: pilha de sistema copiada do `corporate` |
| `font-serif`, `shadow-*`, `letter-spacing`, `spacing`, `destructive-foreground` | ignorados (a plataforma não consome, ou o `TemplateTheme` reprovaria) |
| `destructive`, `success*`, `warning*`, `warning-text` | do `default`: são semânticos, não da marca |
| `info`, `info-foreground` | `primary`, `primary-foreground` |
| `link` | `primary` |
| `surface-raised`, `surface-sunken`, `surface-invert` | `card`, `muted`, `foreground` |

O escuro herda do claro o token que o preset não declara no `dark`.

## Contraste

Onde um par não chega a 4,5:1, a luminosidade (L do oklch) anda em passos de 0,005 até 4,6:1:
- `primary-foreground/primary` e `sidebar-primary-foreground/sidebar-primary`: o fundo de marca é que
  se move, para o texto do botão continuar o do preset;
- os outros pares: o texto se move.

Cada valor ajustado leva no `theme.css` um comentário com o contraste original e o novo.

## Nomes

Preset com nome de empresa ganha pasta e nome neutros: `claude` → `argila`, `vercel` → `monocromo`,
`supabase` → `esmeralda`. O resto mantém o id do tweakcn, com `name` em pt-BR.

## Prévia

960×540 (16:9, o `aspect-video` do card em `card-template.tsx`): o Dashboard do app com a sidebar
expandida, igual às capturas de referência do dono. Tem header (recolher sidebar, busca, "Buscar… Ctrl K",
tema, sino, avatar), a navegação de "Sistema" e "Conta", os quatro cards de métrica com chip de ícone,
o gráfico de barras "Tabelas Criadas por Mês", a rosca "Usuários por Status" e "Atividades Recentes".
É renderizado no Chromium a partir de 1280×720 com as variáveis do próprio `theme.css`. O claro ocupa a
imagem, e o escuro entra numa faixa diagonal à direita.
