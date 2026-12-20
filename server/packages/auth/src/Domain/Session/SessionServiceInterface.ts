import { User } from '../User/User'
import { RevokedSession } from './RevokedSession'
import { Session } from './Session'
import { SessionCreationResult } from './SessionCreationResult'
import { ApiVersion } from '../Api/ApiVersion'

export type McpSessionScope = {
  expiresAt: number | null
  tagUuids: string[] | null
  resource?: import('@standardrednotes/security').McpResourceScope
}

export type SessionDeviceInfo = { description: string; client?: string; os?: string }

export interface SessionServiceInterface {
  createNewSessionForUser(dto: {
    user: User
    apiVersion: ApiVersion
    userAgent: string
    readonlyAccess: boolean
    mcp?: McpSessionScope
    snjs?: string
    application?: string
    ipAddress?: string | null
  }): Promise<SessionCreationResult>
  createNewEphemeralSessionForUser(dto: {
    user: User
    apiVersion: ApiVersion
    userAgent: string
    readonlyAccess: boolean
    mcp?: McpSessionScope
    snjs?: string
    application?: string
    ipAddress?: string | null
  }): Promise<SessionCreationResult>
  refreshTokens(dto: {
    session: Session
    isEphemeral: boolean
    apiVersion: ApiVersion
    snjs?: string
    application?: string
  }): Promise<SessionCreationResult>
  getRevokedSessionFromToken(token: string): Promise<RevokedSession | null>
  markRevokedSessionAsReceived(revokedSession: RevokedSession): Promise<RevokedSession>
  getDeviceInfo(session: Session): SessionDeviceInfo
  getOperatingSystemInfoFromUserAgent(userAgent: string): string
  getBrowserInfoFromUserAgent(userAgent: string): string
  createRevokedSession(session: Session): Promise<RevokedSession>
}
