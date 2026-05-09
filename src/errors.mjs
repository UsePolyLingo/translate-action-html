/**
 * Retry transient API failures; respect RateLimitError.retryAfter.
 * @param {() => Promise<unknown>} fn
 * @param {{ retries?: number, baseDelayMs?: number }} opts
 */
export async function withRetry(fn, { retries = 3, baseDelayMs = 1000 } = {}) {
  let lastErr
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      const status = /** @type {{ status?: number, retryAfter?: number }} */ (e).status
      const retryAfter = /** @type {{ retryAfter?: number }} */ (e).retryAfter
      // Do not retry client errors except 429
      if (status === 401 || status === 403 || status === 404) throw e
      if (status === 429) {
        const sec = typeof retryAfter === 'number' ? retryAfter : 60
        await sleep(sec * 1000)
        continue
      }
      if (status >= 500 || status === undefined || Number.isNaN(status)) {
        await sleep(baseDelayMs * 2 ** attempt)
        continue
      }
      if (status >= 400) throw e
      await sleep(baseDelayMs * 2 ** attempt)
    }
  }
  throw lastErr
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}
