import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  RowValues,
  TABLE_STYLE,
} from '@lowcodejs/shared'
import type {
  Category,
  Field,
  PermissionBinding,
  QueryFilter,
  Table,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

export type FolderAction = 'VIEW_ROW' | 'UPDATE_ROW'

/** Who the folder rule weighs: the account and the closure of its groups. */
export type FolderActor = {
  readonly userId: string | undefined
  readonly groupIds: ReadonlySet<string>
}

/** The folders of a FILES table, when some of them has an access rule. */
export type FolderRules = {
  readonly slug: string
  /** Node id -> the effective binding (`null` = no limit). */
  readonly effective: ReadonlyMap<string, PermissionBinding | null>
}

/**
 * Folder permission of the Documents layout (decision #62), pure rules over
 * the table at hand: the `RowAccessGuardService` adds this to the other
 * guards (all in AND).
 *
 * - A folder that does not set the action inherits from the parent folder;
 *   the root limits nothing beyond the table.
 * - An item passes when **any** of its folders admits the action (an item in
 *   several folders is seen by whoever sees any of them).
 * - An item without folder ("Sem classificação") follows the table rule.
 */
@Service()
export default class FolderAccessService {
  /** The rules of the table for the action, or `null` when nothing limits. */
  rules(table: Table, action: FolderAction): FolderRules | null {
    if (table.style !== TABLE_STYLE.FILES) return null
    const field = FolderAccessService.folderField(table)
    if (!field) return null

    const effective = new Map<string, PermissionBinding | null>()
    FolderAccessService.walk(field.category ?? [], null, action, effective)

    const restricted = [...effective.values()].some((binding) => binding)
    if (!restricted) return null
    return { slug: field.slug, effective }
  }

  /**
   * The listing fragment: an item in an admitted folder, or without folder.
   * One `$in`, which both drivers translate (`null` and `[]` are "no folder").
   */
  listQuery(rules: FolderRules, actor: FolderActor): QueryFilter {
    const admitted: Array<string | null | never[]> = []
    for (const [id, binding] of rules.effective) {
      if (FolderAccessService.admits(binding, actor)) admitted.push(id)
    }
    return { [rules.slug]: { $in: [...admitted, null, []] } }
  }

  /** The same, on a row at hand. */
  rowAdmitted(
    rules: FolderRules,
    actor: FolderActor,
    row: Readonly<Record<string, unknown>>,
  ): boolean {
    // The listing's account: no folder passes; with folders, one of them has
    // to be a known node that admits.
    const folders = FolderAccessService.folderValues(row[rules.slug])
    if (folders.length === 0) return true
    return folders.some(
      (id) =>
        rules.effective.has(id) &&
        FolderAccessService.admits(rules.effective.get(id) ?? null, actor),
    )
  }

  /** Every target folder admits (create and move an item into a folder). */
  targetsAdmitted(
    rules: FolderRules,
    actor: FolderActor,
    value: unknown,
  ): boolean {
    return FolderAccessService.folderValues(value)
      .filter((id) => rules.effective.has(id))
      .every((id) =>
        FolderAccessService.admits(rules.effective.get(id) ?? null, actor),
      )
  }

  /** The actor passes the binding: public, or a member of the group. */
  private static admits(
    binding: PermissionBinding | null,
    actor: FolderActor,
  ): boolean {
    if (!binding) return true
    if (binding.kind === PERMISSION_TARGET.PUBLIC) return true
    if (binding.kind !== PERMISSION_TARGET.GROUP || !binding.group) return false
    return actor.groupIds.has(binding.group)
  }

  private static walk(
    nodes: ReadonlyArray<Category>,
    inherited: PermissionBinding | null,
    action: FolderAction,
    effective: Map<string, PermissionBinding | null>,
  ): void {
    for (const node of nodes) {
      let binding = inherited
      const own = node.permissions?.[action]
      if (own !== undefined) binding = own
      effective.set(node.id, binding)
      FolderAccessService.walk(node.children ?? [], binding, action, effective)
    }
  }

  /** The folders field: the layout's category, or the first live CATEGORY. */
  private static folderField(table: Table): Field | undefined {
    const fields = (table.fields ?? []).filter(
      (field) => field.type === FIELD_TYPE.CATEGORY && !field.trashed,
    )
    const configured = table.layoutFields?.category
    return fields.find((field) => field._id === configured) ?? fields[0]
  }

  /** A CATEGORY value as a list of ids (a single one stores a loose id). */
  private static folderValues(value: unknown): string[] {
    return RowValues.textItems(RowValues.itemsOf(value)).filter(
      (id) => id !== '',
    )
  }
}
