import * as bcrypt from 'bcryptjs'
import { mcpResourceScope } from '@standardrednotes/security'
import { Result, UniqueEntityId, UseCaseInterface } from '@standardrednotes/domain-core'

import { McpTokenRepositoryInterface } from '../../McpToken/McpTokenRepositoryInterface'
import { checkMcpAccess, type McpAllowed } from '../../AccessPolicies'
import { ReadMemberships, resolveMcpResourceGrant } from '../../McpToken/McpResourceGrant'

import { AuthenticateWithMcpTokenDTO } from './AuthenticateWithMcpTokenDTO'
import { AuthenticateWithMcpTokenResult } from './AuthenticateWithMcpTokenResult'

/**
 * Standard Red Notes: authenticates a headless MCP bridge using a revocable,
 * scoped MCP token INSTEAD of email+password.
 *
 * The plaintext token has the form `<tokenUuid>.<secret>`. We split on the first
 * '.', load the row by uuid, then bcrypt.compare the secret against the stored
 * hash. This avoids scanning all rows: the uuid prefix tells us exactly which
 * row to verify against.
 *
 * SECURITY: fails closed. Any malformed token, missing row, non-match, or
 * expired token returns Result.fail and grants no access.
 */
export class AuthenticateWithMcpToken implements UseCaseInterface<AuthenticateWithMcpTokenResult> {
  constructor(
    private mcpTokenRepository: McpTokenRepositoryInterface,
    private readMemberships?: ReadMemberships,
    private mcpAllowed?: McpAllowed,
  ) {}

  async execute(dto: AuthenticateWithMcpTokenDTO): Promise<Result<AuthenticateWithMcpTokenResult>> {
    if (typeof dto.token !== 'string' || dto.token.length === 0) {
      return Result.fail('Invalid MCP token')
    }

    const separatorIndex = dto.token.indexOf('.')
    if (separatorIndex <= 0 || separatorIndex >= dto.token.length - 1) {
      return Result.fail('Invalid MCP token')
    }

    const tokenUuid = dto.token.substring(0, separatorIndex)
    const secret = dto.token.substring(separatorIndex + 1)

    const mcpToken = await this.mcpTokenRepository.findById(new UniqueEntityId(tokenUuid))
    if (mcpToken === null) {
      return Result.fail('Invalid MCP token')
    }

    const matches = await bcrypt.compare(secret, mcpToken.props.hashedToken)
    if (!matches) {
      return Result.fail('Invalid MCP token')
    }

    if (mcpToken.props.expiresAt !== null && !(mcpToken.props.expiresAt.getTime() > Date.now())) {
      return Result.fail('MCP token has expired')
    }

    if (
      !(await checkMcpAccess(this.mcpAllowed, mcpToken.props.userUuid, undefined, {
        createdAt: mcpToken.props.createdAt,
      }))
    ) {
      return Result.fail('Invalid MCP token')
    }

    let resource
    try {
      const { wrappedKeys, userUuid, scope } = mcpToken.props
      // Old vault grants have only a listing ID. Preserve bridge-filtered read-only
      // sync for that exact stored format. Never accept it at issuance.
      const envelope = scope === 'read' && wrappedKeys.trimStart().startsWith('{') ? JSON.parse(wrappedKeys) : null
      if (
        envelope &&
        'vaultUuid' in envelope &&
        Object.keys(envelope).every((key) => ['nonce', 'ciphertext', 'tools', 'vaultUuid'].includes(key))
      ) {
        resource = mcpResourceScope({ legacyVaultRead: true, vaultUuid: envelope.vaultUuid })
      } else {
        resource = await resolveMcpResourceGrant(
          wrappedKeys,
          userUuid,
          scope,
          this.readMemberships,
          mcpToken.id.toString(),
        )
      }
    } catch {
      return Result.fail('Invalid MCP token')
    }

    // Best-effort bookkeeping; never let it affect the auth decision.
    try {
      await this.mcpTokenRepository.updateLastUsedAt(mcpToken.id, new Date())
    } catch {
      // Intentionally ignored: failing to record last-used time must not block auth.
    }

    return Result.ok({
      userUuid: mcpToken.props.userUuid,
      scope: resource?.relayTokenUuid ? 'read' : mcpToken.props.scope,
      expiresAt: mcpToken.props.expiresAt,
      scopeTagUuids: mcpToken.props.scopeTagUuids,
      ...(resource && { resource }),
    })
  }
}
