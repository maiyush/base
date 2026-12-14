/**
 * Types of the Passwords module (apps/modules/passwords).
 *
 * Modelled on the Forum (channels + messages), but:
 * - "messages" become "password entries" (PasswordEntry) encrypted at rest;
 * - channels are private by default (passbolt-like).
 */

import type {
  RowFormattableValue,
  RowObjectId,
  PasswordsChannelCreateValidator,
  PasswordsChannelUpdateValidator,
  PasswordsEntryCreateValidator,
  PasswordsEntryUpdateValidator,
} from '@lowcodejs/shared'

import type { z } from '#core/validator'
export type PasswordUserRef = {
  _id: string
  name: string
  /** Empty for whoever sees the public channel without being a member. */
  email: string
}

/** Channel (vault): groups password entries and controls who accesses them. */
export type PasswordChannel = {
  _id: string
  name: string
  description: string | null
  private: boolean
  owner: PasswordUserRef | string
  members: Array<PasswordUserRef | string>
  entriesCount?: number
  createdAt: string
  updatedAt: string
}

/**
 * Password entry. `secret` and `notes` are returned ALREADY DECRYPTED to
 * authorized members; in the database they live only as ciphertext.
 */
export type PasswordEntry = {
  _id: string
  channel: string
  title: string
  username: string | null
  url: string | null
  secret: string
  notes: string | null
  author: PasswordUserRef | string
  createdAt: string
  updatedAt: string
}

/**
 * The entry in the listing: without the `secret`. The screen shows one
 * password at a time, on reveal, and the listing returned all of them
 * decrypted at once. The secret leaves through the entry read.
 */
export type PasswordEntrySummary = Omit<PasswordEntry, 'secret'>

export type CreateChannelInput = z.infer<typeof PasswordsChannelCreateValidator>
export type UpdateChannelInput = z.infer<
  typeof PasswordsChannelUpdateValidator
>['body']
export type CreateEntryInput = z.infer<
  typeof PasswordsEntryCreateValidator
>['body']
export type UpdateEntryInput = z.infer<
  typeof PasswordsEntryUpdateValidator
>['body']

/**
 * An id read from a lean document of the dynamic table: the string, the already
 * populated document (`{ _id }`) or the raw ObjectId of a non-serialized document.
 */
export type LeanId = RowFormattableValue | RowObjectId
