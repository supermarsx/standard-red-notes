import 'reflect-metadata'
import type { Request, Response } from 'express'
import { McpTokensController } from './McpTokensController'

const noteUuid = 'b72140cf-3e91-4f66-87c2-66c8240c1456'
it.each(['take', 'submit'])('does not %s on a connection lost during authentication', async (action) => {
  const { response } = fixture()
  const redis = { eval: jest.fn().mockResolvedValue(['empty']) }
  const controller = new McpTokensController({} as never, {} as never, redis as never)
  const submitting = action === 'submit'
  Object.assign(response.locals, {
    user: { uuid: noteUuid },
    session: { uuid: noteUuid, readonly_access: submitting },
    readOnlyAccess: submitting,
    mcpScope: submitting ? { access: 'read', relayTokenUuid: noteUuid, folderScoped: true } : undefined,
    mcpRelayTokens: submitting ? undefined : [noteUuid],
  })
  Object.assign(response, { destroyed: !submitting })
  const body = { action, tokenUuids: [noteUuid], id: noteUuid, ciphertext: Buffer.alloc(40).toString('base64') }
  await controller.relay({ aborted: submitting, body } as Request, response as unknown as Response)
  expect(redis.eval).not.toHaveBeenCalled()
  expect(response.send).not.toHaveBeenCalled()
})

it('records a completed edit even if the worker has disconnected before receiving its acknowledgment', async () => {
  const { response } = fixture()
  const redis = { eval: jest.fn().mockResolvedValue(['applied', noteUuid]) }
  const controller = new McpTokensController({} as never, {} as never, redis as never)
  Object.assign(response.locals, {
    user: { uuid: noteUuid },
    session: { uuid: noteUuid, readonly_access: false },
    mcpRelayTokens: [noteUuid],
  })
  Object.assign(response, { destroyed: true })
  const body = { action: 'finish', id: noteUuid, tokenUuid: noteUuid, status: 'applied', noteUuid }
  await controller.relay({ body } as Request, response as unknown as Response)
  expect(redis.eval).toHaveBeenCalledTimes(1)
  expect(response.send).not.toHaveBeenCalled()
})

it('refuses relay creation without Redis and forbids a scoped client from minting another token', async () => {
  const service = { callAuthServer: jest.fn() }
  const controller = new McpTokensController(service as never, {} as never)
  const { response } = fixture()
  Object.assign(response.locals, { session: { uuid: noteUuid, readonly_access: false } })
  const request = { body: { wrappedKeys: JSON.stringify({ folderScoped: true, relay: true }) } } as Request
  await controller.create(request, response as unknown as Response)
  expect(response.status).toHaveBeenCalledWith(503)
  response.locals.mcpScope = { access: 'write' }
  await controller.create(request, response as unknown as Response)
  expect(response.status).toHaveBeenCalledWith(403)
  expect(service.callAuthServer).not.toHaveBeenCalled()
})

it('does not cache relay responses and rejects unsigned worker requests', async () => {
  const { response } = fixture()
  const controller = new McpTokensController({} as never, {} as never)
  await controller.relay(
    { body: { action: 'take', tokenUuids: [noteUuid] } } as Request,
    response as unknown as Response,
  )
  expect(response.status).toHaveBeenCalledWith(403)
  expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store')
})
function fixture() {
  const redis = { set: jest.fn(), exists: jest.fn().mockResolvedValue(0) }
  const controller = new McpTokensController({} as never, {} as never, redis as never)
  const response = {
    locals: { user: { uuid: 'account' }, readOnlyAccess: false, mcpScope: undefined as unknown },
    status: jest.fn().mockReturnThis(),
    setHeader: jest.fn(),
    send: jest.fn(),
  }
  const pulse = (editing: boolean) =>
    controller.presence({ body: { noteUuid, editing } } as Request, response as unknown as Response)
  return { redis, response, pulse }
}
it('scopes a ten second editing pulse to the authenticated user and note', async () => {
  const { redis, response, pulse } = fixture()
  await pulse(true)
  expect(redis.set).toHaveBeenCalledWith('mcp:editing:account:' + noteUuid, '1', 'EX', 10)
  await pulse(false)
  expect(redis.exists).toHaveBeenCalledWith('mcp:editing:account:' + noteUuid)
  expect(response.send).toHaveBeenLastCalledWith({ active: false })
})
it('prevents read-only clients from announcing edits and scoped tokens from polling', async () => {
  const { redis, response, pulse } = fixture()
  response.locals.readOnlyAccess = true
  response.locals.mcpScope = { access: 'read' }
  await pulse(true)
  await pulse(false)
  expect(response.status).toHaveBeenCalledWith(403)
  expect(redis.set).not.toHaveBeenCalled()
  expect(redis.exists).not.toHaveBeenCalled()
})
