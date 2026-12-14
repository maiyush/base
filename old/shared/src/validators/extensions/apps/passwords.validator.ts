import {
  z,
  partialFields,
  objectId,
  safeHref as safeHrefRule,
} from '../../../validator.js'

/** Passwords module entry. */

/** The schema pieces of the passwords extension: Zod factories its validators share. */
export class PasswordsSchemas {
  /** `:channelId`, repeated in 6 routes, before only as hand-written JSON Schema. */
  static readonly channelParams = () => {
    return { channelId: objectId() }
  }

  /** Plus `:entryId`: points to a password inside the channel. */
  static readonly entryParams = () => {
    return {
      ...PasswordsSchemas.channelParams(),
      entryId: objectId(),
    }
  }

  // Create and Update describe the same object: the fields are born from a function and
  // Update makes them optional and never `null` (`backend.md` §4.4). The ones that accept
  // `null` (clear) stay out, the same in both. Each block is a function, and not a
  // constant: the Zod node carries its own options.
  private static readonly channelFields = () => {
    return {
      name: z.string().trim().min(1).max(120),
      private: z.boolean(),
      members: z.array(objectId()),
    }
  }

  private static readonly channelOptionals = () => {
    return {
      description: z.string().trim().max(2000).nullable().optional(),
    }
  }

  static readonly createChannel = () => {
    const { private: privacy, members, name } = PasswordsSchemas.channelFields()
    return {
      name,
      ...PasswordsSchemas.channelOptionals(),
      // Private by default.
      private: privacy.default(true),
      members: members.default([]),
    }
  }

  static readonly updateChannel = () => {
    return {
      ...partialFields(PasswordsSchemas.channelFields()),
      ...PasswordsSchemas.channelOptionals(),
    }
  }

  private static readonly entryFields = () => {
    return {
      title: z.string().trim().min(1).max(200),
      secret: z.string().min(1).max(10000),
    }
  }

  private static readonly entryOptionals = () => {
    return {
      username: z.string().trim().max(320).nullable().optional(),
      // Plain `z.string()` let `javascript:` and `//attacker.tld` be stored, and the
      // vault render puts this value straight into an `href`. The same rule as the menu.
      url: safeHrefRule(2000).nullable().optional(),
      notes: z.string().max(10000).nullable().optional(),
    }
  }

  static readonly createEntry = () => {
    return {
      ...PasswordsSchemas.entryFields(),
      ...PasswordsSchemas.entryOptionals(),
    }
  }

  static readonly updateEntry = () => {
    return {
      ...partialFields(PasswordsSchemas.entryFields()),
      ...PasswordsSchemas.entryOptionals(),
    }
  }
}

// ── One validator per route (`backend.md` §3) ─────────────────────────

export const PasswordsChannelCreateValidator = z.object(
  PasswordsSchemas.createChannel(),
)

export const PasswordsChannelDeleteValidator = z.object(
  PasswordsSchemas.channelParams(),
)

export const PasswordsChannelUpdateValidator = z.object({
  params: z.object(PasswordsSchemas.channelParams()),
  body: z.object(PasswordsSchemas.updateChannel()),
})

export const PasswordsEntryCreateValidator = z.object({
  params: z.object(PasswordsSchemas.channelParams()),
  body: z.object(PasswordsSchemas.createEntry()),
})

export const PasswordsEntryDeleteValidator = z.object(
  PasswordsSchemas.entryParams(),
)

export const PasswordsEntryListValidator = z.object(
  PasswordsSchemas.channelParams(),
)

export const PasswordsEntryShowValidator = z.object(
  PasswordsSchemas.entryParams(),
)

export const PasswordsEntryUpdateValidator = z.object({
  params: z.object(PasswordsSchemas.entryParams()),
  body: z.object(PasswordsSchemas.updateEntry()),
})
