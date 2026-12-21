import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { json } from 'express'
import { Container } from 'inversify'
import { InversifyExpressServer } from 'inversify-express-utils'
import { readDirectory, revokeSubject } from '../../Service/Authentik/Directory'
import './AuthentikScimController'

const token = 'a'.repeat(32)
const scim = 'application/scim+json'
const user = {
  userName: 'Alice',
  externalId: 'Case-Sensitive',
  emails: [{ value: 'ALICE@example.org', primary: true }],
}
let server: Server
let url: string
let folder: string
let file: string
beforeAll(async () => {
  const app = await new InversifyExpressServer(new Container())
    .setConfig((router) => {
      router.use(json({ type: scim, limit: '2mb' }))
      router.use(json({ limit: '5mb' }))
    })
    .build()
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1/authentik/scim/v2'
})
afterAll(async () => {
  server.close()
  await once(server, 'close')
})
beforeEach(async () => {
  folder = await fs.mkdtemp(join(tmpdir(), 'authentik-scim-'))
  const settings = join(folder, 'settings.json')
  file = settings + '.authentik.json'
  jest.replaceProperty(process, 'env', {
    ...process.env,
    SERVER_SETTINGS_PATH: settings,
    AUTHENTIK_SCIM_TOKEN: token,
    AUTHENTIK_CLIENT_SECRET: 'separate-client-secret',
    AUTHENTIK_MODE: 'off',
    AUTHENTIK_SCIM_ENFORCE: 'false',
  })
})
afterEach(async () => {
  jest.restoreAllMocks()
  await fs.rm(folder, { recursive: true, force: true })
})

async function request(
  path: string,
  status = 200,
  method = 'GET',
  body?: unknown,
  auth = 'Bearer ' + token,
  type = scim,
) {
  const response = await fetch(url + '/' + path, {
    method,
    headers: { authorization: auth, 'Content-Type': type },
    body: JSON.stringify(body),
  })
  const raw = await response.text()
  expect({ status: response.status, error: response.ok ? '' : raw }).toMatchObject({ status })
  expect(response.headers.get('cache-control')).toBe('no-store')
  if (status === 204) {
    return
  }
  expect(response.headers.get('content-type')).toContain(scim)
  const result = JSON.parse(raw)
  if (status >= 400) {
    expect(result).toMatchObject({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: String(status) })
    expect(raw).not.toContain(token)
  }
  if (status === 201) {
    expect(response.headers.get('location')).toBe(result.meta.location)
  }
  return result
}

it('reports missing enforced storage while still allowing first provisioning', async () => {
  process.env.AUTHENTIK_MODE = 'required'
  process.env.AUTHENTIK_SCIM_ENFORCE = 'true'
  await expect(readDirectory()).rejects.toMatchObject({ status: 503 })
  const created = await request('Users', 201, 'POST', user)
  expect((await readDirectory()).users[0].id).toBe(created.id)
})

it('authenticates discovery and all directory operations independently of enforcement', async () => {
  await request('ServiceProviderConfig', 401, 'GET', undefined, '')
  await request('Users', 401, 'POST', user, 'Bearer ' + 'b'.repeat(32))
  expect(await request('ServiceProviderConfig')).toMatchObject({
    patch: { supported: true },
    bulk: { supported: false, maxOperations: 1000 },
    filter: { supported: true },
  })
  await request('ServiceProviderConfig/other', 404)
  process.env.AUTHENTIK_SCIM_TOKEN = token.slice(1)
  await request('Users', 503)
  delete process.env.AUTHENTIK_SCIM_TOKEN
  await request('Groups', 503)
  process.env.AUTHENTIK_SCIM_TOKEN = token
  delete process.env.SERVER_SETTINGS_PATH
  await request('Users', 503)
  expect(await fs.readdir(folder)).toEqual([])
})

it('rejects provisioning when the bearer token is also the OIDC secret', async () => {
  process.env.AUTHENTIK_CLIENT_SECRET = token
  await request('ServiceProviderConfig', 503)
  process.env.AUTHENTIK_CLIENT_SECRET = ' ' + token + ' '
  await request('Users', 503, 'POST', user)
  expect(await fs.readdir(folder)).toEqual([])
})

it('accepts a full Authentik membership batch and both forms of pathless replace', async () => {
  const group = await request('Groups', 201, 'POST', { displayName: 'Team' })
  const path = 'Groups/' + group.id
  const users = Array.from({ length: 1000 }, (_, index) => ({
    id: randomUUID(),
    userName: 'user' + index,
    externalId: 'subject' + index,
    email: 'user' + index + '@example.org',
    active: true,
    validAfter: 0,
  }))
  const directory = await readDirectory()
  await fs.writeFile(file, JSON.stringify({ ...directory, users }))
  const members = users.map(({ id }) => ({ value: id }))
  const operations = members.map((member) => ({ op: 'add', path: 'members', value: [member] }))
  const patch = (Operations: unknown[], status = 200) => request(path, status, 'PATCH', { Operations })
  expect((await patch(operations)).members).toEqual(members)
  const clear = { op: 'replace', path: null, value: { members: [] } }
  await patch([clear, ...operations], 400)
  expect((await readDirectory()).groups[0].members).toEqual(users.map(({ id }) => id))
  const updated = await patch([
    { op: 'replace', value: { displayName: 'New team' } },
    clear,
    operations[1],
    operations[0],
    { op: 'remove', path: 'members[value eq "' + users[1].id + '"]' },
  ])
  expect(updated).toMatchObject({ displayName: 'New team', members: [members[0]] })
})

it('keeps bearer provisioning independent while rejecting unsafe enforcement settings', async () => {
  process.env.AUTHENTIK_SCIM_ENFORCE = 'true'
  process.env.AUTHENTIK_MODE = 'optional'
  await expect(readDirectory()).rejects.toMatchObject({ status: 503 })
  const created = await request('Users', 201, 'POST', user)
  expect(await request('Users')).toMatchObject({ Resources: [created] })
  process.env.AUTHENTIK_MODE = 'required'
  delete process.env.AUTHENTIK_SCIM_TOKEN
  expect((await readDirectory()).users[0].id).toBe(created.id)
  await request('Users', 503)
})

it('provisions only directory fields, with exact subject matching and paginated filters', async () => {
  const created = await request('Users', 201, 'POST', { ...user, password: 'sensitive', roles: ['admin'] })
  expect(created).toMatchObject({ active: true, emails: [{ value: 'alice@example.org', primary: true }] })
  expect(created.validAfter).toBeUndefined()
  expect(await request('Users/' + created.id)).toEqual(created)
  expect(await readDirectory()).toEqual({
    groups: [],
    users: [
      {
        id: created.id,
        userName: 'Alice',
        externalId: user.externalId,
        email: 'alice@example.org',
        active: true,
        validAfter: 0,
      },
    ],
  })
  expect(await request('Users?filter=userName eq "alice"')).toMatchObject({ Resources: [created] })
  expect(await request('Users?filter=externalId eq "case-sensitive"')).toMatchObject({ totalResults: 0 })
  expect(await request('Users?filter=externalId eq "Case-Sensitive"&count=0')).toMatchObject({
    totalResults: 1,
    Resources: [],
  })
  expect(await request('Users?startIndex=2')).toMatchObject({ itemsPerPage: 0 })
  await request('Users?filter=userName co "alice"', 400)
  await request('Users', 409, 'POST', user)
  await request('Users', 409, 'POST', { ...user, userName: 'Other', externalId: 'other' })
  await request('Users', 400, 'POST', { ...user, externalId: '' })
  await request('Users', 400, 'POST', { ...user, active: 'false' })
  await request('Users', 400, 'POST', { ...user, emails: [{ value: 'broken' }] })
})

it('rolls back identity changes and serializes signed logout with PATCH and PUT', async () => {
  const { id } = await request('Users', 201, 'POST', user)
  const path = 'Users/' + id
  await request(path, 400, 'PUT', { ...user, externalId: 'different' })
  await request(path, 400, 'PATCH', {
    Operations: [
      { op: 'replace', value: { active: false } },
      { op: 'replace', path: 'emails', value: [{ value: 'other@example.org' }] },
    ],
  })
  expect((await readDirectory()).users[0]).toMatchObject({ active: true, validAfter: 0 })
  const future = Date.now() + 10000
  await Promise.all([
    revokeSubject(user.externalId, future),
    request(path, 200, 'PATCH', { Operations: [{ op: 'Replace', path: 'active', value: false }] }),
  ])
  await revokeSubject(user.externalId, 1)
  await revokeSubject(user.externalId.toLowerCase(), future + 100)
  const disabled = (await readDirectory()).users[0]
  expect(disabled.active).toBe(false)
  expect(disabled.validAfter).toBeGreaterThanOrEqual(future)
  expect(disabled.validAfter).toBeLessThan(future + 100)
  await request(path, 200, 'PUT', { ...user, userName: 'renamed', active: true })
  expect((await readDirectory()).users[0].validAfter).toBeGreaterThan(disabled.validAfter)
})

it('applies membership changes atomically and retains a disabled subject on DELETE', async () => {
  const { id } = await request('Users', 201, 'POST', user)
  const members = [{ value: id }]
  const group = await request('Groups', 201, 'POST', { displayName: 'Team', externalId: 'grp', members })
  const path = 'Groups/' + group.id
  expect(await request('Groups?filter=displayName eq "team"')).toMatchObject({ Resources: [group] })
  const patch = (Operations: unknown[], status = 200) => request(path, status, 'PATCH', { Operations })
  await patch(
    [
      { op: 'remove', path: 'members' },
      { op: 'add', path: 'members', value: [{ value: group.id }] },
    ],
    400,
  )
  expect(await request(path)).toEqual(group)
  expect(await patch([{ op: 'remove', path: 'members[value eq "' + id + '"]' }])).toMatchObject({ members: [] })
  expect(
    await patch([
      { op: 'Add', path: 'members', value: members },
      { op: 'add', value: { members } },
    ]),
  ).toMatchObject({ members })
  expect(await patch([{ op: 'remove', path: 'members', value: members }])).toMatchObject({ members: [] })
  await request(path, 200, 'PUT', { displayName: 'Renamed', members })
  await request('Users/' + id, 204, 'DELETE')
  expect(await request(path)).toMatchObject({ members: [], externalId: 'grp' })
  expect(await request('Users/' + id)).toMatchObject({ active: false })
  expect((await readDirectory()).users[0].validAfter).toBeGreaterThan(0)
  await request(path, 204, 'DELETE')
  await request(path, 404)
})

it('rejects oversized JSON and fails closed on corrupt persisted data without exposing it', async () => {
  await request('Users', 413, 'POST', { ...user, extra: 'a'.repeat(2 * 1024 * 1024) }, undefined, 'application/json')
  await request('Users', 201, 'POST', user, undefined, 'application/json')
  const corrupt = JSON.stringify({ users: [], groups: [{ displayName: token, id: 'invalid', members: [] }] })
  await fs.writeFile(file, corrupt)
  await request('Users', 503)
  await request('Groups', 503, 'POST', { displayName: 'Test' })
  expect(await fs.readFile(file, 'utf8')).toBe(corrupt)
})
