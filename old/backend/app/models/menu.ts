import { MENU_ITEM_TYPE, PERMISSION_TARGET } from '@lowcodejs/shared'
import type { Menu as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

import { PermissionBindingModel } from './_shared'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const MENU_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Menu',
  collection: 'menus',
  scoped: true,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    slug: { kind: 'string', required: true },
    type: {
      kind: 'string',
      required: true,
      default: MENU_ITEM_TYPE.SEPARATOR,
      enum: Object.values(MENU_ITEM_TYPE),
    },
    table: { kind: 'objectId', default: null, ref: 'Table' },
    parent: { kind: 'objectId', default: null, ref: 'Menu' },
    html: { kind: 'string', default: null },
    url: { kind: 'string', default: null },
    icon: { kind: 'string', default: null },
    extension: {
      kind: 'subdocument',
      default: null,
      withId: true,
      fields: {
        pkg: { kind: 'string', required: true },
        extensionId: { kind: 'string', required: true },
      },
    },
    owner: { kind: 'objectId', default: null, ref: 'User' },
    order: { kind: 'number', default: 0 },
    isInitial: { kind: 'boolean', default: false },
    visibility: {
      kind: 'subdocument',
      default: null,
      fields: PermissionBindingModel.permissionBindingFields(
        PERMISSION_TARGET.PUBLIC,
      ),
    },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { parent: 1, order: 1 } },
    { keys: { isInitial: 1 } },
    { keys: { workspace: 1, slug: 1, trashed: 1 } },
    // One live item per slug: the use-case `slugTaken` is a read before the write,
    // and two simultaneous creates passed both (`backend.md` §4.11, #242). Partial
    // because the trash keeps the slug of a restored twin. A database with a live
    // duplicate does not create it; the migration reports the list.
    {
      keys: { workspace: 1, slug: 1 },
      options: {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_workspace_slug',
      },
    },
  ],
})
