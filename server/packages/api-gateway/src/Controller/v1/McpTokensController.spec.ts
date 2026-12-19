import 'reflect-metadata'
import type { Request, Response } from 'express'
import { McpTokensController } from './McpTokensController'

const noteUuid = 'b72140cf-3e91-4f66-87c2-66c8240c1456'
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
