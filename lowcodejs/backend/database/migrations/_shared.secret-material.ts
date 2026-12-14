/**
 * The cipher of the migrations that seal secrets at rest (61, 62, 77) and of the one that
 * re-encrypts with the current key (81): the field-by-field seal. Runs as a standalone script, without
 * `SecretCryptoService` (which needs the container); the algorithm is the same, from
 * `SecretCryptoBase`.
 */

import type { Collection, Document, WithId } from 'mongodb'

import { SecretCryptoBase } from '#services/secret-crypto/secret-crypto.base'

export class SecretMaterial extends SecretCryptoBase {
  /** `purpose` names what the migration encrypts ("the Setting secrets"). */
  constructor(readonly purpose: string) {
    super()
  }

  /**
   * Seals a text field of the document. `empty` when there is no text, `already`
   * when it was already sealed. The filter repeats the value: if another write happened
   * between the read and the update, this one does not overwrite it with a ciphertext of the
   * old value.
   */
  async sealField(
    collection: Collection<Document>,
    document: WithId<Document>,
    field: string,
    context: string,
  ): Promise<'empty' | 'already' | 'sealed'> {
    const value: unknown = document[field]
    if (typeof value !== 'string' || value.length === 0) return 'empty'
    if (this.isSealed(value)) return 'already'

    await collection.updateOne(
      { _id: document._id, [field]: value },
      { $set: { [field]: this.seal(value, context) } },
    )
    return 'sealed'
  }

  /**
   * Re-encrypts an already sealed field with the current key. `current` when it was already
   * under it, `unreadable` when no known key opens it. The filter repeats the
   * value, as in {@link sealField}.
   */
  async resealField(
    collection: Collection<Document>,
    document: WithId<Document>,
    field: string,
    context: string,
  ): Promise<'empty' | 'current' | 'resealed' | 'unreadable'> {
    const value: unknown = document[field]
    if (typeof value !== 'string' || !this.isSealed(value)) return 'empty'

    const outcome = this.reseal(value, context)
    if (outcome.status !== 'resealed') return outcome.status

    await collection.updateOne(
      { _id: document._id, [field]: value },
      { $set: { [field]: outcome.value } },
    )
    return 'resealed'
  }
}
