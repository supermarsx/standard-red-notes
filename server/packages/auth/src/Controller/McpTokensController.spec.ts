import { Result } from '@standardrednotes/domain-core'

import { McpTokensController } from './McpTokensController'

describe('MCP login', () => {
  it.each([null, Date.now() + 86_400_000])(
    'passes the same epoch deadline to session creation and the bridge (%p)',
    async (expiresAt) => {
      const createResponse = jest.fn().mockResolvedValue({ session: {}, response: { sessionBody: {} } })
      const auth = {
        resource: {
          vaultUuid: '11111111-1111-4111-8111-111111111111',
          vaultSystemIdentifier: '22222222-2222-4222-8222-222222222222',
        },
        userUuid: '00000000-0000-0000-0000-000000000000',
        scope: 'read',
        scopeTagUuids: null,
        expiresAt: expiresAt === null ? null : new Date(expiresAt),
      }
      const dependencies = [
        {},
        {},
        {},
        { execute: async () => Result.ok(auth) },
        { execute: async () => Result.ok({ wrappedKeys: 'wrapped' }) },
        {},
        { resolveAuthResponseFactoryVersion: () => ({ createResponse }) },
        { findOneByUuid: async () => ({ uuid: auth.userUuid }) },
      ] as unknown as ConstructorParameters<typeof McpTokensController>
      const response = await new McpTokensController(...dependencies).authenticate({
        token: 'id.secret',
        userAgent: 'MCP',
      })
      expect(createResponse).toHaveBeenCalledWith(
        expect.objectContaining({ mcp: { expiresAt, tagUuids: null, resource: auth.resource }, readonlyAccess: true }),
      )
      expect(response.data).toMatchObject({ mcp_scope: { access: 'read', expiresAt, ...auth.resource } })
    },
  )
})
