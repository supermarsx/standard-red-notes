import { MapperInterface } from '@standardrednotes/domain-core'

import { McpToken } from '../Domain/McpToken/McpToken'
import { McpTokenHttpProjection } from '../Infra/Http/Projection/McpTokenHttpProjection'

export class McpTokenHttpMapper implements MapperInterface<McpToken, McpTokenHttpProjection> {
  toDomain(_projection: McpTokenHttpProjection): McpToken {
    throw new Error('Not implemented yet.')
  }

  toProjection(domain: McpToken): McpTokenHttpProjection {
    // Never include the plaintext secret, its hash, or the wrapped key material
    // in the list projection. Only metadata.
    let tools: string[] | undefined
    let vaultUuid: string | undefined
    let relay = false
    try {
      const envelope = JSON.parse(domain.props.wrappedKeys)
      relay = domain.props.scope === 'write' && envelope?.relay === true
      if (
        Array.isArray(envelope?.tools) &&
        envelope.tools.length <= 64 &&
        envelope.tools.every((tool: unknown) => typeof tool === 'string' && /^[a-z]{1,16}\.[a-zA-Z]{1,16}$/.test(tool))
      ) {
        tools = envelope.tools
      }
      if (typeof envelope?.vaultUuid === 'string' && /^[a-f0-9-]{36}$/i.test(envelope.vaultUuid)) {
        vaultUuid = envelope.vaultUuid
      }
    } catch {
      // Older clients may use an opaque key envelope.
    }
    return {
      ...(tools && { tools }),
      ...(relay && { relay: true }),
      ...(vaultUuid && { vaultUuid }),
      uuid: domain.id.toString(),
      label: domain.props.label,
      scope: domain.props.scope,
      scopeTagUuids: domain.props.scopeTagUuids,
      createdAt: domain.props.createdAt.toISOString(),
      lastUsedAt: domain.props.lastUsedAt ? domain.props.lastUsedAt.toISOString() : null,
      expiresAt: domain.props.expiresAt ? domain.props.expiresAt.toISOString() : null,
    }
  }
}
