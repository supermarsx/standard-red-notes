import 'reflect-metadata'
import type { Request, Response } from 'express'
import { DataSource } from 'typeorm'
import { ContactDiscovery1795996800000 } from '../../../../migrations/sqlite/1795996800000-contact-discovery'
import { ServerSettingsOverlayReader } from '../../FS/ServerSettingsOverlayReader'
import { BaseContactDiscoveryController } from './BaseContactDiscoveryController'

const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'
const id = (uuid: string) => Buffer.from(`1:${uuid}:${'a'.repeat(64)}:${'b'.repeat(64)}`).toString('base64')

describe('contact discovery', () => {
  let source: DataSource
  let policy: 'off' | 'mutual' | 'approval'
  let controller: BaseContactDiscoveryController

  beforeEach(async () => {
    source = await new DataSource({ type: 'better-sqlite3', database: ':memory:' }).initialize()
    await source.query(
      'CREATE TABLE users (uuid varchar(36) PRIMARY KEY NOT NULL, email varchar(254), workspace_identifier varchar(255))',
    )
    await source.query('INSERT INTO users VALUES (?, ?, ?), (?, ?, ?)', [
      alice,
      'alice@example.com',
      'default',
      bob,
      'bob@example.com',
      'default',
    ])
    const runner = source.createQueryRunner()
    await new ContactDiscovery1795996800000().up(runner)
    await runner.release()
    const settings = new ServerSettingsOverlayReader(undefined)
    policy = 'approval'
    jest.spyOn(settings, 'contactDiscovery').mockImplementation(async () => policy)
    controller = new BaseContactDiscoveryController(source, settings)
  })

  afterEach(async () => source.destroy())

  const call = (uuid: string, body: object, readOnlyAccess = false) =>
    controller.contactDiscovery(
      { body } as Request,
      {
        locals: { user: { uuid }, readOnlyAccess },
        setHeader: jest.fn(),
      } as unknown as Response,
    )
  const configure = (uuid: string, mode: string) => call(uuid, { action: 'configure', mode, collaborationId: id(uuid) })
  const status = (uuid: string) => call(uuid, { action: 'status' })
  const request = (uuid: string, email: string) => call(uuid, { action: 'request', email })

  it('reveals neither ID until the targeted recipient approves and suppresses IDs after opt-out', async () => {
    expect((await call(alice, { action: 'configure', mode: 'approval', collaborationId: id(bob) })).statusCode).toBe(
      400,
    )
    await configure(alice, 'approval')
    await configure(bob, 'approval')
    expect(await request(alice, 'bob@example.com')).toEqual(await request(alice, 'unknown@example.com'))
    expect(await status(alice)).toMatchObject({ json: { matches: [], incoming: [] } })
    expect(await status(bob)).toMatchObject({
      json: { matches: [], incoming: [{ email: 'alice@example.com', senderUuid: alice }] },
    })
    await call(alice, { action: 'approve', senderUuid: alice, recipientUuid: bob })
    expect(await status(alice)).toMatchObject({ json: { matches: [] } })
    await call(bob, { action: 'approve', senderUuid: alice })
    expect(await status(alice)).toMatchObject({ json: { matches: [{ uuid: bob, collaborationId: id(bob) }] } })
    expect(await status(bob)).toMatchObject({ json: { matches: [{ uuid: alice, collaborationId: id(alice) }] } })
    await configure(bob, 'off')
    expect(await status(alice)).toMatchObject({ json: { matches: [] } })
  })

  it.each(['mysql', 'mariadb'])(
    'reads the committed attempt count after acquiring both profile locks on %s',
    async (type) => {
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ mode: 'mutual', attempt_day: 0, attempts: 0 }])
        .mockResolvedValueOnce([{ uuid: bob }])
        .mockResolvedValueOnce([
          { user_uuid: alice, mode: 'mutual', attempts: 30, attempt_day: Math.floor(Date.now() / 86_400_000) },
          { user_uuid: bob, mode: 'mutual', attempts: 0, attempt_day: 0 },
        ])
      const transaction = jest.fn(async (_isolation, execute) => execute({ query }))
      const settings = new ServerSettingsOverlayReader(undefined)
      jest.spyOn(settings, 'contactDiscovery').mockResolvedValue('mutual')
      controller = new BaseContactDiscoveryController(
        { options: { type }, transaction } as unknown as DataSource,
        settings,
      )
      const result = await request(alice, 'bob@example.com')
      expect(result.statusCode).toBe(429)
      expect(transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function))
      expect(query).toHaveBeenLastCalledWith(
        expect.stringContaining('ORDER BY user_uuid FOR UPDATE'),
        [alice, bob].sort(),
      )
      expect(query).toHaveBeenCalledTimes(3)
    },
  )

  it('supports simultaneous mutual requests and applies the instance policy on every call', async () => {
    policy = 'mutual'
    expect((await configure(alice, 'approval')).statusCode).toBe(400)
    await configure(alice, 'mutual')
    await configure(bob, 'mutual')
    await request(alice, 'bob@example.com')
    expect(await status(bob)).toMatchObject({ json: { matches: [], incoming: [] } })
    await Promise.all([request(bob, 'alice@example.com'), request(alice, 'bob@example.com')])
    expect(await status(alice)).toMatchObject({ json: { matches: [{ uuid: bob, collaborationId: id(bob) }] } })
    expect((await call(alice, { action: 'status' }, true)).statusCode).toBe(403)
    policy = 'off'
    expect(await status(alice)).toMatchObject({ json: { policy: 'off', matches: [], incoming: [] } })
    expect((await request(bob, 'alice@example.com')).statusCode).toBe(403)
  })
})
