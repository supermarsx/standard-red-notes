import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

@Entity({ name: 'sessions' })
export class Session {
  @PrimaryGeneratedColumn('uuid')
  declare uuid: string

  @Column({ name: 'auth_generation', type: 'int', default: 0, update: false })
  declare authGeneration: number

  @Column({
    name: 'user_uuid',
    length: 255,
    nullable: true,
  })
  @Index('index_sessions_on_user_uuid')
  declare userUuid: string

  @Column({
    name: 'private_identifier',
    length: 36,
    nullable: true,
    type: 'varchar',
    comment: 'Used to identify a session without exposing the UUID in client-side cookies.',
  })
  @Index('index_sessions_on_private_identifier')
  declare privateIdentifier: string | null

  @Column({
    name: 'hashed_access_token',
    length: 255,
  })
  declare hashedAccessToken: string

  @Column({
    name: 'hashed_refresh_token',
    length: 255,
  })
  declare hashedRefreshToken: string

  @Column({
    name: 'access_expiration',
    type: 'datetime',
    default:
      /* istanbul ignore next */
      () => 'CURRENT_TIMESTAMP',
  })
  declare accessExpiration: Date

  @Column({
    name: 'refresh_expiration',
    type: 'datetime',
  })
  declare refreshExpiration: Date

  @Column({
    name: 'api_version',
    length: 255,
    nullable: true,
  })
  declare apiVersion: string

  @Column({
    name: 'user_agent',
    type: 'text',
    nullable: true,
  })
  declare userAgent: string | null

  @Column({
    name: 'ip_address',
    type: 'varchar',
    length: 45,
    nullable: true,
  })
  declare ipAddress: string | null

  @Column({
    name: 'created_at',
    type: 'datetime',
  })
  declare createdAt: Date

  @Column({
    name: 'updated_at',
    type: 'datetime',
  })
  @Index('index_sessions_on_updated_at')
  declare updatedAt: Date

  @Column({
    name: 'readonly_access',
    type: 'tinyint',
    nullable: false,
    default: 0,
  })
  declare readonlyAccess: boolean

  @Column({
    name: 'version',
    type: 'smallint',
    nullable: true,
    default: 1,
  })
  declare version: number | null

  @Column({
    name: 'application',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  declare application: string | null

  @Column({
    name: 'snjs',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  declare snjs: string | null

  // Absolute epoch milliseconds. MySQL may return bigint as a string.
  @Column({ name: 'mcp_expires_at', type: 'bigint', nullable: true, update: false })
  declare mcpExpiresAt: number | string | null

  /**
   * Standard Red Notes: when a session is minted by an MCP token, this carries
   * either a legacy tag UUID array or { resource, tagUuids } for restricted sessions in
   * the cross-service token's `mcp_scope`. Tag-scope is enforced client-side by
   * the bridge; the read/write scope reuses `readonlyAccess`.
   */
  @Column({
    name: 'mcp_scope_tag_uuids',
    type: 'text',
    nullable: true,
  })
  declare mcpScopeTagUuids: string | null
}
