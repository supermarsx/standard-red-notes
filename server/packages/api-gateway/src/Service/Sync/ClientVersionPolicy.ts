import type { Request, Response } from 'express'

// Compatibility policy only. These versions are reported by the client.
export function requiredClientVersion(header: unknown, env: NodeJS.ProcessEnv, now: number): string | undefined {
  const match = typeof header === 'string' && /^(Web|Desktop|Mobile)-(\d+)\.(\d+)\.(\d+)(?: \(\d+\))?$/.exec(header)
  if (!match) return
  const deadline = env.SRN_CLIENT_UPDATE_AFTER
  if (!deadline || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(deadline)) return
  const time = Date.parse(deadline)
  if (!Number.isFinite(time) || new Date(time).toISOString().replace('.000Z', 'Z') !== deadline || now < time) return
  const minimum = env['SRN_MIN_' + match[1].toUpperCase() + '_VERSION']
  if (!minimum || !/^\d+\.\d+\.\d+$/.test(minimum)) return
  const expected = minimum.split('.').map(Number)
  const actual = match.slice(2).map(Number)
  if (![...expected, ...actual].every(Number.isSafeInteger)) return
  const diff = actual.findIndex((part, i) => part !== expected[i])
  return diff >= 0 && actual[diff] < expected[diff] ? minimum : undefined
}

export function rejectOutdatedClient(request: Request, response: Response): boolean {
  const minimum = requiredClientVersion(request.headers?.['x-application-version'], process.env, Date.now())
  if (!minimum) return false
  response
    .status(426)
    .send({
      error: {
        code: 'CLIENT_UPDATE_REQUIRED',
        message: 'Update Red Notes to version ' + minimum + ' or later to resume sync.',
        minimum,
      },
      transient: false,
    })
  return true
}
