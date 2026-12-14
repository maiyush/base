/**
 * Bulk action over single calls, without a dedicated endpoint
 * (`frontend.md` §8): each item runs to the end, and the caller reports
 * "N of M" from the result.
 */

/**
 * `Promise.allSettled` with a concurrency cap.
 *
 * Each item runs to the end, with or without failure, and the result comes out in
 * item order, the same contract as `allSettled`. The difference is that at most
 * `concurrency` run at the same time: firing one request per item all at
 * once, with a whole page selection, floods the API.
 *
 * `runPool` from `chunking.ts` does not fit here: it aborts on the first
 * failure, which is right for the parts of an upload and wrong for a batch
 * action, where each item is independent.
 */
export async function settleInPool<T, TResult>(
  items: Array<T>,
  concurrency: number,
  worker: (item: T) => Promise<TResult>,
): Promise<Array<PromiseSettledResult<TResult>>> {
  const results: Array<PromiseSettledResult<TResult>> = []
  // A single iterator, shared across the lanes: each `next()` is synchronous, so
  // each item goes to a single lane, in order; the role of the old `cursor`.
  const pending = items.entries()

  async function lane(): Promise<void> {
    for (const [index, item] of pending) {
      try {
        results[index] = {
          status: 'fulfilled',
          value: await worker(item),
        }
      } catch (reason) {
        results[index] = { status: 'rejected', reason }
      }
    }
  }

  const lanes: Array<Promise<void>> = []
  const size = Math.max(1, Math.min(concurrency, items.length))
  for (let i = 0; i < size; i += 1) lanes.push(lane())
  await Promise.all(lanes)

  return results
}
