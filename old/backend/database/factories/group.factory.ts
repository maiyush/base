import crypto from 'node:crypto'

import type { Group } from '@lowcodejs/shared'

/** User group records for the specs. */
export class GroupFactory {
  /** A complete `Group`, with no capability at all, with whatever the case overrides. */
  static readonly makeGroup = (overrides: Partial<Group> = {}): Group => {
    return {
      _id: crypto.randomUUID(),
      name: 'Grupo',
      slug: 'grupo',
      description: null,
      permissions: [],
      encompasses: [],
      createdAt: new Date(),
      updatedAt: null,
      trashedAt: null,
      trashed: false,
      ...overrides,
    }
  }
}
