/**
 * Pure URL validator/normalizer for the Super editor "Tweet / X post" embed
 * block.
 *
 * The block shows a local reference with a link to the original post. Only
 * http(s) URLs on a twitter.com or x.com domain with a `/<user>/status/<id>`
 * permalink are accepted. A valid URL becomes a canonical HTTPS link.
 */

/** Allowed apex hosts (matched exactly or as a `*.host` subdomain). */
const ALLOWED_TWEET_HOSTS = ['twitter.com', 'x.com']

function isAllowedHost(host: string): boolean {
  const lower = host.toLowerCase()
  return ALLOWED_TWEET_HOSTS.some((allowed) => lower === allowed || lower.endsWith(`.${allowed}`))
}

export function sanitizeTweetUrl(raw: string | null | undefined): string {
  const input = (raw || '').trim()
  if (!input) {
    return ''
  }

  // Require an explicit http/https scheme up front so a string like
  // "javascript:alert(1)" can never be coerced into a "valid" URL.
  if (!/^https?:\/\//i.test(input)) {
    return ''
  }

  let parsed: URL
  try {
    parsed = new URL(input)
  } catch {
    return ''
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return ''
  }

  if (!isAllowedHost(parsed.hostname)) {
    return ''
  }

  // Must be a status permalink: /<user>/status/<numeric id> (also accept the
  // legacy /statuses/<id> form). We extract the id and rebuild a canonical URL
  // so query strings / fragments / trackers are dropped.
  const match = parsed.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})\/?$/)
  if (!match) {
    return ''
  }

  const user = match[1]
  const id = match[2]
  return `https://twitter.com/${user}/status/${id}`
}

/**
 * Convenience predicate mirroring sanitizeTweetUrl for readability at call
 * sites that just need a boolean.
 */
export function isValidTweetUrl(raw: string | null | undefined): boolean {
  return sanitizeTweetUrl(raw) !== ''
}

export type TweetReference = { handle: string; statusId: string; url: string }

/**
 * Split an already-sanitized status URL back into its handle and status id so the
 * block can render a readable reference WITHOUT contacting X. Returns null for
 * anything sanitizeTweetUrl would reject, so callers cannot display a reference
 * to a URL they would not have been allowed to link to in the first place.
 */
export function parseTweetUrl(raw: string | null | undefined): TweetReference | null {
  const url = sanitizeTweetUrl(raw)
  if (!url) {
    return null
  }
  // Safe to match against the CANONICAL output rather than the caller's input:
  // sanitizeTweetUrl rebuilt this string itself from the two captured groups.
  const match = url.match(/^https:\/\/twitter\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,25})$/)
  if (!match) {
    return null
  }
  return { handle: match[1], statusId: match[2], url }
}
