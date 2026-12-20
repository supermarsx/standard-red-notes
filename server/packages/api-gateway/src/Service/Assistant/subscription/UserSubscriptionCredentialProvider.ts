import { hkdfSync } from 'node:crypto'
import { resolve } from 'node:path'
import { buildDefaultOAuthConfig } from './oauthConfig'
import { isValidAdminUuid, isValidPairingState } from './pairingValidation'
import { SubscriptionCredential, SubscriptionCredentialProvider } from './SubscriptionCredentialProvider'
import { SubscriptionStatus, SubscriptionTokenStore } from './SubscriptionTokenStore'

/** Callers supply the authenticated principal, never a request-selected slot. */
export interface UserSubscriptionCredentialProviderInterface {
  getStatus(userUuid: string): Promise<SubscriptionStatus>
  devicePairing(userUuid: string, state?: string): Promise<{ state: string; userCode?: string; paired: boolean }>
  unpair(userUuid: string): Promise<void>
  getFreshCredential(userUuid: string): Promise<SubscriptionCredential | null>
}

function ownerId(uuid: string): string {
  // The existing UUID validator checks syntax only, not administrator privileges.
  if (!isValidAdminUuid(uuid)) {
    throw new Error('A valid authenticated user UUID is required.')
  }
  return uuid.toLowerCase()
}

/**
 * One bounded encrypted store for all personal pairings, separate from the
 * deployment catalog even when an administrator names a slot after a UUID.
 * Reuse the store's byte, record and pending limits and its atomic revocation.
 * No user-controlled paths, per-user provider cache or catalog operations.
 */
export class UserSubscriptionCredentialProvider implements UserSubscriptionCredentialProviderInterface {
  readonly #provider: SubscriptionCredentialProvider

  constructor(deploymentTokenPath: string, encryptionKeyHex: string, now: () => number = Date.now) {
    const key = encryptionKeyHex.trim()
    if (!/^[a-f0-9]{64}$/i.test(key)) {
      throw new Error('Personal subscription pairing requires a 32-byte hex encryption key.')
    }
    const derived = hkdfSync('sha256', Buffer.from(key, 'hex'), '', 'srn:chatgpt:user-subscriptions:v1', 32)
    const store = new SubscriptionTokenStore(
      `${resolve(deploymentTokenPath)}.users.json`,
      Buffer.from(derived).toString('hex'),
    )
    // Deployment-specific PKCE clients and token URL overrides must not
    // receive personal device grants or refresh tokens.
    this.#provider = new SubscriptionCredentialProvider(
      store,
      buildDefaultOAuthConfig(() => undefined),
      undefined,
      now,
    )
  }

  async getStatus(userUuid: string): Promise<SubscriptionStatus> {
    return this.#provider.getStatus(ownerId(userUuid))
  }

  async devicePairing(userUuid: string, state?: string) {
    const owner = ownerId(userUuid)
    if (state !== undefined && !isValidPairingState(state)) {
      throw new Error('Invalid device pairing state.')
    }
    return this.#provider.devicePairing(owner, owner, state)
  }

  async unpair(userUuid: string): Promise<void> {
    return this.#provider.unpair(ownerId(userUuid))
  }

  async getFreshCredential(userUuid: string): Promise<SubscriptionCredential | null> {
    return this.#provider.getFreshCredential(ownerId(userUuid))
  }
}
