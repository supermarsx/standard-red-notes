import { createHash } from 'node:crypto'
import type { Redis } from 'ioredis'
import type { ResponseLocals } from '../Controller/ResponseLocals'

const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)

const validCiphertext = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length > 1.5 * 1024 * 1024 || value.length < 40) {
    return false
  }
  const bytes = Buffer.from(value, 'base64')
  // 12-byte IV, nonempty plaintext and 16-byte authentication tag.
  return bytes.length > 28 && bytes.toString('base64') === value
}

// All keys share an account hash slot. Redis time controls the deadline, including
// for claimed jobs. The 45s execution window never slides. A terminal receipt
// has its own 45s read window, and the 24h replay guard stores only IDs and hashes.
const script = `
local jobs, deadlines, seen, receipt = KEYS[1], KEYS[2], KEYS[3], KEYS[4]
local action, id, token, session = ARGV[1], ARGV[2], ARGV[3], ARGV[4]
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
for _, old in ipairs(redis.call('ZRANGEBYSCORE', deadlines, '-inf', now)) do
  redis.call('HDEL', jobs, old, old..':body', old..':claim', old..':status', old..':note')
end
redis.call('ZREMRANGEBYSCORE', deadlines, '-inf', now)
if action == 'submit' then
  redis.call('ZREMRANGEBYSCORE', seen, '-inf', now)
  if redis.call('ZSCORE', seen, id) or redis.call('ZSCORE', seen, ARGV[6]) or
     redis.call('HEXISTS', jobs, id) == 1 or redis.call('EXISTS', receipt) == 1 then return {'conflict'} end
  if redis.call('ZCARD', deadlines) >= 16 or redis.call('ZCARD', seen) >= 8192 then return {'full'} end
  redis.call('ZADD', seen, now + 86400000, id, now + 86400000, ARGV[6])
  redis.call('PEXPIRE', seen, 86400000)
  redis.call('ZADD', deadlines, now + 45000, id)
  redis.call('HSET', jobs, id, token, id..':body', ARGV[5], id..':status', 'pending')
  redis.call('PEXPIRE', jobs, 45000)
  redis.call('PEXPIRE', deadlines, 45000)
  return {'pending'}
end
if action == 'take' or action == 'take-bounded' then
  local allowed = {}
  for i = 5, #ARGV do allowed[ARGV[i]] = true end
  for _, candidate in ipairs(redis.call('ZRANGE', deadlines, 0, -1)) do
    local owner = redis.call('HGET', jobs, candidate)
    if allowed[owner] then
      local body = redis.call('HGET', jobs, candidate..':body')
      if body then
        -- Check before claiming. The buffered RPC reply needs room for its envelope.
        if action == 'take-bounded' and #body > 393216 then return {'unclaimed-large'} end
        redis.call('HSET', jobs, candidate..':claim', session)
        redis.call('HDEL', jobs, candidate..':body')
        return {'job', candidate, owner, body}
      end
    end
  end
  return {'empty'}
end
local result = redis.call('HMGET', receipt, 'token', 'session', 'status', 'note')
if result[1] then
  if result[1] ~= token then return {'expired'} end
  if action == 'finish' and (result[2] ~= session or result[3] ~= ARGV[5] or result[4] ~= ARGV[6]) then
    return {'conflict'}
  end
  return {result[3], result[4]}
end
if redis.call('HGET', jobs, id) ~= token or not redis.call('ZSCORE', deadlines, id) then
  return {'expired'}
end
if action == 'finish' then
  if redis.call('HGET', jobs, id..':claim') ~= session then return {'conflict'} end
  redis.call('HSET', receipt, 'token', token, 'session', session, 'status', ARGV[5], 'note', ARGV[6])
  redis.call('PEXPIRE', receipt, 45000)
  redis.call('HDEL', jobs, id, id..':claim', id..':status', id..':note')
  redis.call('ZREM', deadlines, id)
  return {ARGV[5], ARGV[6]}
end
return {redis.call('HGET', jobs, id..':status'), redis.call('HGET', jobs, id..':note') or ''}
`

export async function relayMcpJob(redis: Redis | undefined, locals: ResponseLocals, body: Record<string, unknown>) {
  const { user, session, mcpScope, mcpRelayTokens, readOnlyAccess } = locals
  const { action, id, ciphertext, tokenUuids, tokenUuid, status, noteUuid } = body
  const error = (code: number, reason: string) => ({ code, data: { error: { code: reason } } })
  const forbidden = error(403, 'FORBIDDEN')
  const invalid = error(400, 'INVALID_RELAY_REQUEST')
  if (!uuid(user?.uuid) || !uuid(session?.uuid) || locals.sharedVaultOwnerContext) {
    return forbidden
  }
  let token = ''
  let args: string[] = []
  if (action === 'submit' || action === 'status') {
    if (
      !uuid(mcpScope?.relayTokenUuid) ||
      mcpScope.access !== 'read' ||
      !session.readonly_access ||
      !readOnlyAccess ||
      (!mcpScope.folderScoped && !mcpScope.sharedVaultUuid)
    ) {
      return forbidden
    }
    token = mcpScope.relayTokenUuid
    if (tokenUuid !== undefined && tokenUuid !== token) {
      return forbidden
    }
    if (!uuid(id)) {
      return invalid
    }
    if (action === 'submit') {
      if (!validCiphertext(ciphertext)) {
        return invalid
      }
      args = [ciphertext, createHash('sha256').update(ciphertext).digest('hex')]
    }
  } else if (action === 'take' || action === 'finish') {
    if (mcpScope || readOnlyAccess !== false || session.readonly_access !== false || !Array.isArray(mcpRelayTokens)) {
      return forbidden
    }
    const owned = new Set(mcpRelayTokens)
    if (action === 'take') {
      if (!Array.isArray(tokenUuids) || !tokenUuids.length || tokenUuids.length > 32 || !tokenUuids.every(uuid)) {
        return invalid
      }
      args = tokenUuids.filter((candidate) => owned.has(candidate))
    } else {
      if (
        !uuid(id) ||
        !uuid(tokenUuid) ||
        (status !== 'applied' && status !== 'rejected') ||
        (noteUuid !== undefined && (status !== 'applied' || !uuid(noteUuid)))
      ) {
        return invalid
      }
      if (!owned.has(tokenUuid)) {
        return forbidden
      }
      token = tokenUuid
      args = [status, noteUuid ?? '']
    }
  } else {
    return invalid
  }
  const unavailable = error(503, 'RELAY_UNAVAILABLE')
  if (!redis || (redis.status && redis.status !== 'ready')) {
    return unavailable
  }
  const key = 'mcp:relay:{' + user.uuid + '}:'
  const jobId = action === 'take' ? '' : String(id).toLowerCase()
  try {
    const [state, value, owner, payload] = (await redis.eval(
      script,
      4,
      key + 'jobs',
      key + 'deadlines',
      key + 'seen',
      key + 'receipt:' + jobId,
      action === 'take' && body.bounded === true ? 'take-bounded' : action,
      jobId,
      token,
      session.uuid,
      ...args,
    )) as string[]
    if (action === 'take' && state === 'unclaimed-large') {
      return { code: 200, data: { job: null, requiresHttp: true } }
    }
    if (state === 'full') {
      return error(429, 'RELAY_FULL')
    }
    if (state === 'conflict' || (state === 'expired' && action === 'finish')) {
      return error(409, 'RELAY_CONFLICT')
    }
    if (action === 'take') {
      return { code: 200, data: { job: state === 'job' ? { id: value, tokenUuid: owner, ciphertext: payload } : null } }
    }
    return { code: 200, data: { status: state, ...(value && { noteUuid: value }) } }
  } catch {
    // Redis errors may contain command arguments, including the encrypted payload.
    return unavailable
  }
}
