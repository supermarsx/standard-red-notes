import {
  CrossServiceTokenData,
  TokenEncoderInterface,
  mcpResourceScope,
  permitsMcpVault,
} from '@standardrednotes/security'
import { Result, RoleName, SettingName, UniqueEntityId, UseCaseInterface, Uuid } from '@standardrednotes/domain-core'
import { isDeepStrictEqual } from 'node:util'
import { scimAllows, AuthentikDirectory } from '../../../Infra/FS/AuthentikDirectory'
import { McpTokenRepositoryInterface } from '../../McpToken/McpTokenRepositoryInterface'
import { McpToken } from '../../McpToken/McpToken'
import { resolveMcpResourceGrant } from '../../McpToken/McpResourceGrant'
import { gt, valid } from 'semver'

import { ProjectorInterface } from '../../../Projection/ProjectorInterface'
import { Role } from '../../Role/Role'
import { AuthSessionGenerationService, AuthGenerationChangedError } from '../../Session/AuthSessionGenerationService'
import { Session } from '../../Session/Session'
import { SessionInactivityService } from '../../Session/SessionInactivityService'
import { User } from '../../User/User'
import { UserRepositoryInterface } from '../../User/UserRepositoryInterface'

import { CreateCrossServiceTokenDTO } from './CreateCrossServiceTokenDTO'
import { GroupRepositoryInterface } from '../../Group/GroupRepositoryInterface'
import { accessGroups, effectiveRestrictions, type ReadPolicies } from '../../AccessPolicies'
import { GetSubscriptionSetting } from '../GetSubscriptionSetting/GetSubscriptionSetting'
import { GetRegularSubscriptionForUser } from '../GetRegularSubscriptionForUser/GetRegularSubscriptionForUser'
import { GetActiveSessionsForUser } from '../GetActiveSessionsForUser'
import { GetSetting } from '../GetSetting/GetSetting'

const positiveQuota = (value: string | null | undefined): number | undefined => {
  if (!value || !/^[1-9]\d*$/.test(value)) {
    return undefined
  }
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

export class CreateCrossServiceToken implements UseCaseInterface<string> {
  constructor(
    private userProjector: ProjectorInterface<User>,
    private sessionProjector: ProjectorInterface<Session>,
    private roleProjector: ProjectorInterface<Role>,
    private tokenEncoder: TokenEncoderInterface<CrossServiceTokenData>,
    private userRepository: UserRepositoryInterface,
    private jwtTTL: number,
    private getRegularSubscription: GetRegularSubscriptionForUser,
    private getSubscriptionSettingUseCase: GetSubscriptionSetting,
    private readMemberships: (
      userUuid: string,
    ) => Promise<ReadonlyArray<{ sharedVaultUuid: string; permission: string }>>,
    private getActiveSessions: GetActiveSessionsForUser,
    private applicationVersionThresholdForTokenVersion2: string | undefined,
    private applicationVersionThresholdForTokenVersion3: string | undefined,
    private getSetting: GetSetting,
    // Standard Red Notes: RBAC group repository so tokens carry GROUP-CONFERRED
    // roles too (a user's effective roles are direct ∪ group roles). Optional so
    // existing tests that construct this use case with the original arity keep
    // compiling; when absent, tokens carry direct roles only (previous behavior).
    private groupRepository?: GroupRepositoryInterface,
    private generation?: AuthSessionGenerationService,
    private inactivity?: SessionInactivityService,
    private mcpTokens?: McpTokenRepositoryInterface,
    private readonlyUsers: string[] = [],
    private readPolicies?: ReadPolicies,
    private directory = new AuthentikDirectory(),
  ) {}

  async execute(dto: CreateCrossServiceTokenDTO): Promise<Result<string>> {
    let user: User | undefined | null = dto.user
    if (user === undefined && dto.userUuid !== undefined) {
      const userUuidOrError = Uuid.create(dto.userUuid)
      if (userUuidOrError.isFailed()) {
        return Result.fail(userUuidOrError.getError())
      }
      const userUuid = userUuidOrError.getValue()

      user = await this.userRepository.findOneByUuid(userUuid)
    }

    if (!user) {
      return Result.fail(`Could not find user with uuid ${dto.userUuid}`)
    }

    const roles = await user.roles
    // Single-tier, fully-free instance: every user is treated as Pro. No content
    // size limit here, and projectRoles() below guarantees the Pro role so all
    // role-gated server features (full revision history, unlimited shared vaults,
    // etc.) are unlocked for everyone.
    const hasContentLimit = false

    const applicationVersionThresholds = {
      2: this.applicationVersionThresholdForTokenVersion2,
      3: this.applicationVersionThresholdForTokenVersion3,
    }

    const [settings, groups, policies, member] = await Promise.all([
      this.getSetting.readTokenFeatureSettings(user.uuid),
      accessGroups(user.uuid, this.groupRepository),
      this.readPolicies ? this.readPolicies() : [],
      this.directory.member(user.email),
    ])
    if (member === null || (member && !member.active)) {
      return Result.fail('Account access unavailable')
    }
    const projectedRoles = this.projectRoles(roles, groups?.roles)
    const { deny, limits } = effectiveRestrictions(
      policies,
      user,
      groups,
      projectedRoles.map((role) => role.name),
      member?.groups,
    )
    const authTokenData: CrossServiceTokenData = {
      user: this.projectUser(user),
      roles: projectedRoles,
      shared_vault_owner_context: undefined,
      hasContentLimit: hasContentLimit,
      version: this.determineTokenVersion(applicationVersionThresholds, dto.applicationVersion),
      collaboration_enabled:
        !deny.includes('collaboration') && settings.get(SettingName.NAMES.CollaborationEnabled) !== 'false',
      live_sync_enabled: !deny.includes('liveSync') && settings.get(SettingName.NAMES.LiveSyncEnabled) !== 'false',
      // Standard Red Notes: per-user AI gating + metering (default-on; an admin
      // disabling AI_ENABLED for an abusive user rides along here so the
      // api-gateway can FAIL CLOSED before spending the provider key).
      ai_enabled: !deny.includes('ai') && settings.get(SettingName.NAMES.AiEnabled) !== 'false',
      ai_request_limit: positiveQuota(settings.get(SettingName.NAMES.AiRequestLimit)),
    }

    // The gateway resolves missing user limits from its own defaults before
    // applying these caps. A policy must never replace a lower default.
    if (Object.keys(limits).length) {
      authTokenData.ai_policy_limits = limits
    }

    const aiFiveHourTokenLimit = positiveQuota(settings.get(SettingName.NAMES.AiFiveHourTokenLimit))
    if (aiFiveHourTokenLimit !== undefined) {
      authTokenData.ai_five_hour_token_limit = aiFiveHourTokenLimit
    }
    const aiWeeklyTokenLimit = positiveQuota(settings.get(SettingName.NAMES.AiWeeklyTokenLimit))
    if (aiWeeklyTokenLimit !== undefined) {
      authTokenData.ai_weekly_token_limit = aiWeeklyTokenLimit
    }

    // Standard Red Notes: WORKFLOWS is OPT-IN (default-off) — the field is
    // emitted ONLY when the admin-managed WorkflowsEnabled setting is literally
    // 'true'. Absent means disabled, so pre-existing tokens (and the spec'd
    // payload shape) stay byte-identical for non-entitled users.
    if (!deny.includes('workflows') && settings.get(SettingName.NAMES.WorkflowsEnabled) === 'true') {
      authTokenData.workflows_enabled = true
    }

    // Standard Red Notes: CalDAV is OPT-IN (default-off). Only a literal 'true'
    // is carried across services; absent keeps older tokens compatible and makes
    // the API gateway fail closed for users who never enabled CalDAV.
    if (!deny.includes('caldav') && settings.get(SettingName.NAMES.CaldavEnabled) === 'true') {
      authTokenData.caldav_enabled = true
    }

    // Explicit policy denial must survive a gateway-wide allowAllUsers override.
    // Otherwise keep the existing opt-in shape, including absence for 'false'.
    if (deny.includes('davBridge')) {
      authTokenData.dav_bridge_allowed = false
    } else if (settings.get(SettingName.NAMES.DavBridgeAllowed) === 'true') {
      authTokenData.dav_bridge_allowed = true
    }

    // Standard Red Notes: SERVER-SIDE OCR is OPT-IN (default-off), same shape as
    // WORKFLOWS above — the field is emitted ONLY when the admin-managed
    // OcrServerAllowed setting is literally 'true'. Absent means not allowed, so
    // the api-gateway OcrController FAILS CLOSED (server OCR is an E2E downgrade)
    // and pre-existing tokens for non-entitled users stay byte-identical.
    if (!deny.includes('ocr') && settings.get(SettingName.NAMES.OcrServerAllowed) === 'true') {
      authTokenData.ocr_server_allowed = true
    }

    // Standard Red Notes: SHADOW-BAN projection. A shadow-banned user is NOT
    // rejected (SignIn / AuthenticateUser let them through — isAccessBlocked is
    // false for shadow), but we ride the marker along so downstream services
    // (syncing-server) can SILENTLY degrade their service. OPT-IN shape: the
    // field is emitted ONLY when the user is actively shadow-banned, so every
    // pre-existing token stays byte-identical. Never surfaced to the user.
    if (user.isShadowBanned()) {
      authTokenData.shadow_banned = true
    }

    if (dto.sharedVaultOwnerContext !== undefined) {
      const regularSubscriptionOrError = await this.getRegularSubscription.execute({
        userUuid: dto.sharedVaultOwnerContext,
      })
      if (regularSubscriptionOrError.isFailed()) {
        return Result.fail(regularSubscriptionOrError.getError())
      }
      const regularSubscription = regularSubscriptionOrError.getValue()

      const uploadBytesLimitSettingOrError = await this.getSubscriptionSettingUseCase.execute({
        settingName: SettingName.NAMES.FileUploadBytesLimit,
        userSubscriptionUuid: regularSubscription.uuid,
        allowSensitiveRetrieval: false,
      })
      if (uploadBytesLimitSettingOrError.isFailed()) {
        return Result.fail(uploadBytesLimitSettingOrError.getError())
      }
      const uploadBytesLimitSetting = uploadBytesLimitSettingOrError.getValue()
      const uploadBytesLimit = parseInt(uploadBytesLimitSetting.setting.props.value as string)

      authTokenData.shared_vault_owner_context = {
        upload_bytes_limit: uploadBytesLimit,
      }
    }

    let resolvedSession: Session | undefined = undefined
    if (dto.session !== undefined) {
      resolvedSession = dto.session
      authTokenData.session = this.projectSession(dto.session)
    } else if (dto.sessionUuid !== undefined) {
      const activeSessionsResponse = await this.getActiveSessions.execute({
        userUuid: user.uuid,
        sessionUuid: dto.sessionUuid,
      })
      // Standard Red Notes: a NAMED session that does not resolve is an error,
      // never a token without a `session` claim.
      //
      // This branch is reached from one place: `AuthServer.validateWebsocket`,
      // which carries a websocket connection token. Such a token ALWAYS names a
      // live session — `WebSocketConnectionTokenData.sessionUuid` is required,
      // and both mints read it off an already-authenticated session (the
      // websockets controller off `locals.session.uuid`, the websocket-gateway's
      // `/sockets/tokens` off a cross-service token's `session.uuid`). The one
      // authentication kind with genuinely no session row — a legacy JWT —
      // therefore cannot obtain a connection token at all. So an empty result
      // here means the session is REVOKED, refresh-expired, evicted from the
      // ephemeral cache, or belongs to somebody else; there is no connection
      // kind that legitimately has none.
      //
      // Minting anyway was a control that looked present and did nothing, in
      // two directions at once. Attribution: the `session` claim is the head of
      // the chain `locals.session?.uuid` -> `SyncItemsDTO.sessionUuid` ->
      // `items.updated_with_session`, so every save made on such a connection
      // was written with no attribution. Authorization: every consumer derives
      // read-only access as `session?.readonly_access ?? false` (api-gateway
      // `AuthMiddleware`, auth's `ApiGatewayAuthMiddleware`), so an absent claim
      // silently upgraded a read-only session to read-write.
      //
      // The message names no uuid: it reaches a client as a gRPC status message
      // and as `x-auth-error-message`.
      if (activeSessionsResponse.sessions.length === 0) {
        return Result.fail('Could not find an active session for the supplied session uuid')
      }
      resolvedSession = activeSessionsResponse.sessions[0]
      authTokenData.session = this.projectSession(activeSessionsResponse.sessions[0])
    }

    if (member && (resolvedSession?.userUuid !== user.uuid || !scimAllows(member, resolvedSession.createdAt))) {
      return Result.fail('Account access unavailable')
    }

    // Dropping the scope would turn an MCP session into an ordinary session.
    if (
      deny.includes('mcp') &&
      (dto.relayRequest || resolvedSession?.mcpScopeTagUuids != null || resolvedSession?.mcpExpiresAt != null)
    ) {
      return Result.fail('MCP access unavailable')
    }

    // Standard Red Notes: thread MCP scope from the session into the
    // cross-service token. read/write derives from `readonlyAccess` (reused),
    // and the optional tag-scope is carried verbatim for client-side enforcement.
    if (resolvedSession !== undefined) {
      try {
        const mcpScope = this.projectMcpScope(resolvedSession)
        if (mcpScope !== undefined) {
          authTokenData.mcp_scope = mcpScope
        }
      } catch {
        return Result.fail('Invalid MCP session scope')
      }
    }

    // Read the caller's current authority after preparing the other claims and
    // before entering the final local signing fence. A replica cannot grant access.
    try {
      const memberships = await this.readMemberships(user.uuid)
      const scope = authTokenData.mcp_scope
      if (scope?.relayTokenUuid || dto.relayRequest) {
        if (
          !this.mcpTokens ||
          !resolvedSession ||
          user.isAccessBlocked() ||
          this.readonlyUsers.includes(user.email) ||
          dto.sharedVaultOwnerContext !== undefined
        ) {
          return Result.fail('Relay unavailable')
        }
        const currentGrant = async (token: McpToken) => {
          const { userUuid, scope: access, expiresAt, wrappedKeys } = token.props
          if (
            !scimAllows(member, token.props.createdAt) ||
            userUuid !== user.uuid ||
            access !== 'write' ||
            (expiresAt && !(expiresAt.getTime() > Date.now()))
          ) {
            return null
          }
          try {
            const grant = await resolveMcpResourceGrant(
              wrappedKeys,
              userUuid,
              access,
              async () => memberships,
              token.id.toString(),
            )
            return grant?.relayTokenUuid &&
              !(grant.vaultUuid && grant.sharedVaultUuid && authTokenData.collaboration_enabled === false)
              ? grant
              : null
          } catch {
            return null
          }
        }
        if (scope?.relayTokenUuid) {
          const token = await this.mcpTokens.findById(new UniqueEntityId(scope.relayTokenUuid))
          if (
            !resolvedSession.readonlyAccess ||
            !token ||
            !isDeepStrictEqual(await currentGrant(token), mcpResourceScope(scope))
          ) {
            return Result.fail('Relay grant unavailable')
          }
        } else {
          if (scope || resolvedSession.readonlyAccess || resolvedSession.mcpExpiresAt != null) {
            return Result.fail('Relay worker requires a writable user session')
          }
          const owned = await this.mcpTokens.findByUserUuid(Uuid.create(user.uuid).getValue())
          const grants = await Promise.all(owned.map(currentGrant))
          authTokenData.mcp_relay_tokens = grants.flatMap((grant) =>
            grant?.relayTokenUuid ? [grant.relayTokenUuid] : [],
          )
        }
      }
      const visible = scope?.vaultSystemIdentifier
        ? memberships.filter((row) => row.sharedVaultUuid === scope.sharedVaultUuid)
        : memberships
      if (scope?.sharedVaultUuid && !permitsMcpVault(visible[0]?.permission, scope.access)) {
        return Result.fail('Vault access denied')
      }
      authTokenData.belongs_to_shared_vaults = visible.map(({ sharedVaultUuid, permission }) => ({
        shared_vault_uuid: sharedVaultUuid,
        permission,
      }))
    } catch {
      return Result.fail('Could not verify shared-vault memberships')
    }

    // Compute the lifetime inside the signing fence, after all asynchronous reads.
    const sign = async (): Promise<Result<string>> => {
      // Recheck identity, cutoff and group membership after the asynchronous reads.
      if (member && !isDeepStrictEqual(member, await this.directory.member(user.email))) {
        return Result.fail('Account access unavailable')
      }
      let claims: CrossServiceTokenData & { iat?: number } = authTokenData
      let ttl = this.jwtTTL
      if (resolvedSession?.mcpExpiresAt != null) {
        const iat = Math.floor(Date.now() / 1000)
        const remaining = Math.floor(Number(resolvedSession.mcpExpiresAt) / 1000) - iat
        claims = { ...authTokenData, iat }
        if (!(remaining > 0)) {
          return Result.fail('MCP token has expired')
        }
        ttl = Math.min(ttl, remaining)
      }
      return Result.ok(this.tokenEncoder.encodeExpirableToken(claims, ttl))
    }

    if (this.generation) {
      const expected = user.authGeneration ?? 0
      if (resolvedSession && (resolvedSession.authGeneration ?? 0) !== expected) {
        return Result.fail('Could not find an active session for the supplied session uuid')
      }
      if (resolvedSession && this.inactivity && !(await this.inactivity.check(resolvedSession, true))) {
        return Result.fail('Could not find an active session for the supplied session uuid')
      }
      authTokenData.auth_generation = expected
      try {
        return await this.generation.run(user.uuid, expected, sign)
      } catch (error) {
        if (error instanceof AuthGenerationChangedError) {
          return Result.fail(error.message)
        }
        throw error
      }
    }
    if (resolvedSession && this.inactivity && !(await this.inactivity.check(resolvedSession, true))) {
      return Result.fail('Could not find an active session for the supplied session uuid')
    }
    return sign()
  }

  private projectUser(user: User): { uuid: string; email: string } {
    return this.userProjector.projectSimple(user) as { uuid: string; email: string }
  }

  private projectSession(session: Session): {
    uuid: string
    api_version: string
    created_at: string
    updated_at: string
    device_info: string
    readonly_access: boolean
    access_expiration: string
    refresh_expiration: string
  } {
    return this.sessionProjector.projectSimple(session) as {
      uuid: string
      api_version: string
      created_at: string
      updated_at: string
      device_info: string
      readonly_access: boolean
      access_expiration: string
      refresh_expiration: string
    }
  }

  private projectMcpScope(session: Session): CrossServiceTokenData['mcp_scope'] {
    if (session.mcpScopeTagUuids == null) {
      return undefined
    }
    const stored = JSON.parse(session.mcpScopeTagUuids)
    const legacy = Array.isArray(stored)
    const resource = legacy ? null : mcpResourceScope(stored.resource)
    if (resource && 'legacyVaultRead' in resource && !session.readonlyAccess) {
      throw new Error('Invalid legacy MCP session')
    }
    const tagUuids = legacy ? stored : stored.tagUuids
    if (
      (!legacy && !resource) ||
      (tagUuids != null && (!Array.isArray(tagUuids) || tagUuids.some((tag) => typeof tag !== 'string')))
    ) {
      throw new Error('Invalid MCP session scope')
    }
    return {
      access: session.readonlyAccess || resource?.folderScoped ? 'read' : 'write',
      ...resource,
      tagUuids: tagUuids ?? undefined,
    }
  }

  private projectRoles(
    roles: Array<Role>,
    groupConferredRoleNames: string[] = [],
  ): Array<{ uuid: string; name: string }> {
    const projected = roles.map((role) => this.roleProjector.projectSimple(role) as { uuid: string; name: string })
    // Single-tier, fully-free instance: guarantee every user carries the Pro role
    // so role-gated server features (revision history beyond 30/365 days,
    // shared-vault count limits, etc.) are unlocked for everyone.
    if (!projected.some((role) => role.name === RoleName.NAMES.FullUser)) {
      projected.push({ uuid: `singletier-${RoleName.NAMES.FullUser}`, name: RoleName.NAMES.FullUser })
    }
    // Standard Red Notes: union in RBAC group-conferred role names so the token
    // reflects the user's EFFECTIVE roles (direct ∪ group). Synthetic uuids,
    // mirroring the synthetic Pro role above — consumers key off `name`.
    for (const roleName of groupConferredRoleNames) {
      if (!projected.some((role) => role.name === roleName)) {
        projected.push({ uuid: `group-${roleName}`, name: roleName })
      }
    }
    return projected
  }

  // TODO: Eventually roll out all clients to use version 3
  private determineTokenVersion(
    applicationVersionThresholds: Record<number, string | undefined>,
    applicationVersion?: string,
  ): number {
    let tokenVersion = 1
    // Default to version 1
    if (!applicationVersion) {
      return tokenVersion
    }

    // Extract version number from application version string (format: environment-version, e.g., "web-4.21.0")
    const versionMatch = applicationVersion.match(/(\d+\.\d+\.\d+)/)

    if (!versionMatch) {
      return tokenVersion
    }

    const semver = versionMatch[1]

    for (const [version, threshold] of Object.entries(applicationVersionThresholds)) {
      const versionNumber = parseInt(version, 10)
      if (threshold && valid(threshold) && gt(semver, threshold) && versionNumber > tokenVersion) {
        tokenVersion = versionNumber
      }
    }

    return tokenVersion
  }
}
