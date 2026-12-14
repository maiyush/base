/** The document that has to exist. */
export class Found {
  /**
   * The old `.orFail()` of the Mongoose query: the caller already ensured the
   * document exists (it has just stored it, or a previous guard read it), and
   * absence is a defect, not a 404. It throws an `Error`, which the use-case `try/catch`
   * turns into 500 — as `DocumentNotFoundError` did.
   */
  static async orFail<T>(found: Promise<T | null>): Promise<T> {
    const doc = await found
    if (doc === null) throw new Error('Documento esperado nao existe')
    return doc
  }
}
