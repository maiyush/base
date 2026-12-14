export function sliceOf(
  file: File,
  partNumber: number,
  partSize: number,
): Blob {
  const start = (partNumber - 1) * partSize
  return file.slice(start, Math.min(start + partSize, file.size))
}

/**
 * Runs the parts with a concurrency cap. Without the cap, a 15 GB file
 * would open almost two thousand `PUT`s at once.
 *
 * The first failure stops the pool: the other lanes take no new part, and the
 * `signal` each task receives aborts the in-flight ones. Before, `Promise.all`
 * rejected, the upload was marked as failed, and the lanes kept
 * sending the whole file to a multipart nobody would complete.
 */
export async function runPool<T>(
  items: Array<T>,
  concurrency: number,
  worker: (item: T, signal: AbortSignal) => Promise<void>,
): Promise<void> {
  let cursor = 0
  const controller = new AbortController()

  async function next(): Promise<void> {
    while (cursor < items.length && !controller.signal.aborted) {
      const index = cursor
      cursor += 1
      const item = items[index]
      if (item === undefined) continue
      try {
        await worker(item, controller.signal)
      } catch (error) {
        controller.abort(error)
        throw error
      }
    }
  }

  const lanes = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => next(),
  )

  await Promise.all(lanes)
}
