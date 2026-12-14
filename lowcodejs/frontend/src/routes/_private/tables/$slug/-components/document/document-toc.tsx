import type { CatNode } from '#/lib/document-helpers'
import { walkTree } from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'

type TocItem = {
  readonly id: string
  readonly label: string
  readonly level: number
}

function flatten(nodes: ReadonlyArray<CatNode>): Array<TocItem> {
  const out: Array<TocItem> = []
  walkTree(nodes, (node, depth) =>
    out.push({ id: node.id, label: node.label, level: depth + 1 }),
  )
  return out
}

export function DocumentToc({
  nodes,
  title,
}: {
  readonly nodes: ReadonlyArray<CatNode>
  readonly title: string
}): React.JSX.Element | null {
  const items = flatten(nodes)
  if (!items.length) return null

  return (
    <section
      data-slot="document-toc"
      data-testid="document-toc"
      className="print-only p-4"
    >
      <h2 className="text-2xl font-bold mb-3">{title}</h2>

      <nav aria-label={m.views_document_toc_table_contents()}>
        <ol className="m-0 p-0 list-none">
          {items.map((it) => (
            <li
              key={it.id}
              style={{ paddingLeft: (it.level - 1) * 12 }}
            >
              <a
                href={`#sec-${it.id}`}
                className="toc-link flex items-baseline gap-2 no-underline font-semibold"
              >
                <span className="toc-title">{it.label}</span>
                <span className="toc-dots flex-1 border-b border-dotted border-muted-foreground/40 translate-y-[-2px]" />
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  )
}
