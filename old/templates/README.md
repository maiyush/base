# Templates

Cada pasta é um tema da área administrativa. O backend varre esta pasta no boot
(`TEMPLATES_DIR`); a pasta é a fonte de verdade, sem coleção no banco. O template ativo é o
`TEMPLATE` do Setting da instalação (Configurações › Aparência).

## Estrutura

```
templates/<id>/
  template.json   manifesto (obrigatório)
  theme.css       só variáveis CSS (obrigatório)
  preview.webp    miniatura exibida no seletor (opcional)
  fonts/          arquivos de fonte citados no manifesto (opcional)
```

`default` é obrigatório e espelha `frontend/src/styles.css`. Um template só sobrescreve tokens
que já existem; nunca declara classe.

## template.json

| Campo | Tipo | Regra |
|---|---|---|
| `id` | texto | igual ao nome da pasta; minúsculas, números, `-` e `_` |
| `name`, `version`, `author` | texto | `version` em semver |
| `description` | texto | opcional |
| `preview` | texto | arquivo `.webp`/`.png` na pasta; opcional |
| `fonts` | lista | `{ family, file, weight, style }`; `file` dentro de `fonts/` |
| `supports.darkMode` | booleano | o template trata `.dark` |
| `customizable` | lista | subconjunto de `primary`, `radius`, `fontSans` |

## theme.css

- Seletores aceitos: `:root[data-template="<id>"]` e `:root[data-template="<id>"].dark`.
- Dentro deles, só declarações de variável CSS (`--nome: valor;`) e `color-scheme: light|dark`.
- `@font-face` é aceito, com `src: url("./fonts/arquivo.woff2")`.
- `@import`, qualquer outro `url(...)` e qualquer outro seletor reprovam o template: ele é
  ignorado, com erro no log, e o resto segue.

Para trocar o ativo, o MASTER escolhe o template em Configurações › Aparência. Se a pasta do
template ativo sumir, o sistema usa o `default`.

## Origem

`default` e `corporate` são da casa. Os outros dez (`modern-minimal`, `violet-bloom`, `caffeine`,
`argila`, `monocromo`, `esmeralda`, `ocean-breeze`, `nature`, `cosmic-night`, `elegant-luxury`)
foram adaptados dos presets do [tweakcn](https://github.com/jnsahaj/tweakcn) (Apache-2.0,
`utils/theme-presets.ts`). A conversão:

- cores em `oklch`, com os mesmos tokens do `default`;
- fonte de sistema no lugar da Google Font do preset;
- `destructive`, `success` e `warning` iguais aos do `default`; `info` e `link` saem de `primary`;
  `surface-raised`, `surface-sunken` e `surface-invert` saem de `card`, `muted` e `foreground`;
- par que não passava AA (4,5:1) foi ajustado em luminosidade, com comentário no `theme.css`;
- preset com nome de empresa ganhou nome neutro (`argila`, `monocromo`, `esmeralda`).

Um tema novo do tweakcn (inclusive da página community, pelo CSS exportado) entra pelo mesmo
caminho. `frontend/src/lib/template-tokens.test.ts` reprova o template que declara token a menos
ou a mais que o `default` ou que não passa AA. Detalhes em `.specs/features/templates-tweakcn/design.md`.
