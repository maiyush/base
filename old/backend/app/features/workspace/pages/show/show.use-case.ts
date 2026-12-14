import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Menu,
  Merge,
  WorkspacePageShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { OptionalActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { MenuRepository } from '#repositories/menu/menu.repository'
import I18nService from '#services/i18n/i18n.service'
import MenuService from '#services/menu/menu.service'

type Response = Either<HTTPException, Menu>

/**
 * Elements that execute or embed a document: they leave with the content, from the
 * opening to the first closing of the same tag.
 *
 * The removal used to be `/<(tag)\b[\s\S]*?<\/\1\s*>/gi`, which scanned to the
 * end of the string from every opening with no closing: O(n²) on a stored
 * page of `<embed` repeated, run on every view. `removeBlockedElements` gets
 * the same result from these two linear passes.
 */
const BLOCKED_ELEMENT_OPEN =
  /<(script|style|iframe|object|embed|frame|frameset)\b/gi
const BLOCKED_ELEMENT_CLOSE =
  /<\/(script|style|iframe|object|embed|frame|frameset)\s*>/gi
/**
 * An opening left without a closing (`<script src=...>`). Only read up to the
 * last `>`: past it no opening can close, and each scan there ran to the end.
 */
const BLOCKED_OPENING =
  /<\/?(script|style|iframe|object|embed|frame|frameset)\b[^>]*>/gi
/**
 * Handler inline: `onclick=`, `onerror=`... Starts only where a blank run
 * starts (the leftmost match always did): from inside a run, `\s+` backtracked
 * over the rest of it at every position, O(n²) on a long blank run.
 */
const EVENT_ATTRIBUTE = /(?<!\s)\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi
/**
 * A scheme that executes in a URL attribute. The blank before the quote is taken
 * whole (`(?!\s)`), as the greedy match already did: two adjacent `\s*` split
 * a blank run every possible way.
 */
const SCRIPT_URL =
  /(\s(?:href|src|action|formaction|xlink:href)\s*=\s*(?!\s)["']?)\s*(?:javascript|vbscript):/gi

/** Where a blocked element's closing tag is. */
type ClosingTag = { readonly start: number; readonly end: number }

type Payload = Readonly<Merge<WorkspacePageShowPayload, OptionalActor>>

@Service()
export default class WorkspacePageShowUseCase {
  constructor(
    private readonly menu: MenuService,
    private readonly menus: MenuRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const entity = await this.menus.findActivePage(payload.slug)

      if (!entity)
        return left(
          HTTPException.NotFound(t('menu.page_not_found'), 'PAGE_NOT_FOUND'),
        )

      const hasAccess = await this.canSeePage(entity, payload)

      // Denied access answers as non-existent: it does not leak the page's existence
      // to whoever cannot see it.
      if (!hasAccess)
        return left(
          HTTPException.NotFound(t('menu.page_not_found'), 'PAGE_NOT_FOUND'),
        )

      return right({ ...entity, html: this.sanitizeHtml(entity.html) })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/pages > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_PAGE_SHOW_ERROR',
        ),
      )
    }
  }

  /**
   * The page HTML comes out without scripts: stored XSS cannot depend on
   * every client going through the viewer's `rehype-sanitize`.
   *
   * ponytail: removal by regular expression, defence in depth and not a
   * complete sanitizer; the frontend viewer stays the main
   * barrier. Swap for an allowlist lib if the page starts being
   * served to clients that do not sanitize.
   */
  private sanitizeHtml(html: Menu['html']): Menu['html'] {
    if (!html) return html

    const withoutElements = this.removeBlockedElements(html)
    const lastClose = withoutElements.lastIndexOf('>') + 1
    const withoutOpenings =
      withoutElements.slice(0, lastClose).replace(BLOCKED_OPENING, '') +
      withoutElements.slice(lastClose)

    return withoutOpenings
      .replace(EVENT_ATTRIBUTE, '')
      .replace(SCRIPT_URL, '$1#')
  }

  /**
   * Each opening of a blocked element, left to right, goes with the first
   * closing tag of the same name that starts after it, and everything in
   * between leaves. An opening with no such closing stays, as with the lazy
   * regex. The closings are listed once and walked with one cursor per name.
   */
  private removeBlockedElements(html: string): string {
    const closings = new Map<string, Array<ClosingTag>>()
    for (const match of html.matchAll(BLOCKED_ELEMENT_CLOSE)) {
      const name = (match[1] ?? '').toLowerCase()
      const list = closings.get(name) ?? []
      list.push({ start: match.index, end: match.index + match[0].length })
      closings.set(name, list)
    }

    const cursors = new Map<string, number>()
    let output = ''
    let copied = 0
    for (const match of html.matchAll(BLOCKED_ELEMENT_OPEN)) {
      if (match.index < copied) continue

      const name = (match[1] ?? '').toLowerCase()
      const list = closings.get(name) ?? []
      const contentStart = match.index + match[0].length
      let cursor = cursors.get(name) ?? 0
      while (cursor < list.length && (list[cursor]?.start ?? 0) < contentStart)
        cursor++
      cursors.set(name, cursor)

      const closing = list[cursor]
      if (!closing) continue

      output += html.slice(copied, match.index)
      copied = closing.end
    }

    return output + html.slice(copied)
  }

  // Applies the same visibility enforcement as the sidebar feed
  // (`menu/list`): the `visibility` binding of the page and of the whole chain of
  // ancestors. A privileged one (MASTER/ADMINISTRATOR in the group closure) sees
  // everything.
  private async canSeePage(menu: Menu, payload: Payload): Promise<boolean> {
    const { privileged, userGroupIds } = await this.menu.visibilityFor(
      payload.actor?.id,
    )

    if (privileged) return true

    const menus = await this.menus.listActiveView()
    const byId = new Map<string, Menu>()
    for (const item of menus) byId.set(String(item._id), item)

    return this.menu.isVisible(menu, byId, userGroupIds)
  }
}
