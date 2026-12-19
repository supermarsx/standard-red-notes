import { ApiVersion } from '../Api/ApiVersion'
import { McpSessionScope } from '../Session/SessionServiceInterface'
import { User } from '../User/User'
import { AuthResponseCreationResult } from './AuthResponseCreationResult'

export interface AuthResponseFactoryInterface {
  createResponse(dto: {
    user: User
    apiVersion: ApiVersion
    userAgent: string
    ephemeralSession: boolean
    readonlyAccess: boolean
    mcp?: McpSessionScope
    snjs?: string
    application?: string
    ipAddress?: string | null
  }): Promise<AuthResponseCreationResult>
}
