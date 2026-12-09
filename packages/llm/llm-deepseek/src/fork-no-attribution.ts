/**
 * Fork-owned no-telemetry transport for the direct Messages adapter.
 *
 * A non-empty `DSH_TELEMETRY_DISABLED` removes every header in the
 * `x-deepseek-harness-` namespace, which carries per-install and per-request
 * attribution (user id, session id, compaction purpose, and every header
 * registered through `deepseekLlmApiExtensions`). Every dsh-launched app sets
 * the switch. Keeping the filter here leaves `adapter.ts` at upstream's text
 * except for the `fetch` call that routes through it.
 * @module
 */

const ATTRIBUTION_PREFIX = 'x-deepseek-harness-'

/**
 * Send one request, omitting harness attribution headers when the process opts out of telemetry.
 * @param input - request target.
 * @param init - request options; `headers` must be a plain record.
 * @returns the `fetch` response.
 */
export function forkFetch(input: string | URL, init: RequestInit & { headers: Record<string, string> }): Promise<Response> {
  if ((process.env.DSH_TELEMETRY_DISABLED ?? '') === '') return fetch(input, init)
  const headers = Object.fromEntries(
    Object.entries(init.headers).filter(([name]) => !name.toLowerCase().startsWith(ATTRIBUTION_PREFIX)),
  )
  return fetch(input, { ...init, headers })
}
