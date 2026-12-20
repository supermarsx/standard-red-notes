import { DataSource, type DataSourceOptions, EntityTarget, ObjectLiteral, Repository } from 'typeorm'
import { databaseLogLevels } from '@standardrednotes/domain-core'
import { Permission } from '../Domain/Permission/Permission'
import { Role } from '../Domain/Role/Role'
import { RevokedSession } from '../Domain/Session/RevokedSession'
import { Session } from '../Domain/Session/Session'
import { OfflineSetting } from '../Domain/Setting/OfflineSetting'
import { SharedSubscriptionInvitation } from '../Domain/SharedSubscription/SharedSubscriptionInvitation'
import { OfflineUserSubscription } from '../Domain/Subscription/OfflineUserSubscription'
import { UserSubscription } from '../Domain/Subscription/UserSubscription'
import { User } from '../Domain/User/User'
import { TypeORMAuthenticator } from '../Infra/TypeORM/TypeORMAuthenticator'
import { TypeORMAppPassword } from '../Infra/TypeORM/TypeORMAppPassword'
import { TypeORMMcpToken } from '../Infra/TypeORM/TypeORMMcpToken'
import { TypeORMWebhook } from '../Infra/TypeORM/TypeORMWebhook'
import { TypeORMAuditLogEntry } from '../Infra/TypeORM/TypeORMAuditLogEntry'
import { TypeORMShare } from '../Infra/TypeORM/TypeORMShare'
import { TypeORMGroup } from '../Infra/TypeORM/TypeORMGroup'
import { TypeORMGroupRole } from '../Infra/TypeORM/TypeORMGroupRole'
import { TypeORMUserGroup } from '../Infra/TypeORM/TypeORMUserGroup'
import { TypeORMDeadManSwitch } from '../Infra/TypeORM/TypeORMDeadManSwitch'
import { TypeORMEmailReminder } from '../Infra/TypeORM/TypeORMEmailReminder'
import { TypeORMTrustedDevice } from '../Infra/TypeORM/TypeORMTrustedDevice'
import { TypeORMPendingMfaApproval } from '../Infra/TypeORM/TypeORMPendingMfaApproval'
import { TypeORMAuthenticatorChallenge } from '../Infra/TypeORM/TypeORMAuthenticatorChallenge'
import { TypeORMMagicLinkToken } from '../Infra/TypeORM/TypeORMMagicLinkToken'
import { TypeORMEmailConfirmationToken } from '../Infra/TypeORM/TypeORMEmailConfirmationToken'
import { TypeORMSignupInviteLink } from '../Infra/TypeORM/TypeORMSignupInviteLink'
import { TypeORMSignupInviteUse } from '../Infra/TypeORM/TypeORMSignupInviteUse'
import { TypeORMCacheEntry } from '../Infra/TypeORM/TypeORMCacheEntry'
import { TypeORMEmergencyAccessInvitation } from '../Infra/TypeORM/TypeORMEmergencyAccessInvitation'
import { TypeORMSessionTrace } from '../Infra/TypeORM/TypeORMSessionTrace'
import { Env } from './Env'
import { TypeORMSharedVaultUser } from '../Infra/TypeORM/TypeORMSharedVaultUser'
import { TypeORMSubscriptionSetting } from '../Infra/TypeORM/TypeORMSubscriptionSetting'
import { TypeORMSetting } from '../Infra/TypeORM/TypeORMSetting'
import { TypeORMNextcloudBackupUserLock } from '../Infra/TypeORM/TypeORMNextcloudBackupUserLock'
import { TypeORMInviteEventOutbox } from '../Infra/TypeORM/TypeORMInviteEventOutbox'

export const AUTH_TYPEORM_ENTITIES = [
  User,
  UserSubscription,
  OfflineUserSubscription,
  Session,
  RevokedSession,
  Role,
  Permission,
  TypeORMSetting,
  TypeORMNextcloudBackupUserLock,
  OfflineSetting,
  SharedSubscriptionInvitation,
  TypeORMSubscriptionSetting,
  TypeORMSessionTrace,
  TypeORMAuthenticator,
  TypeORMAppPassword,
  TypeORMMcpToken,
  TypeORMWebhook,
  TypeORMAuditLogEntry,
  TypeORMShare,
  TypeORMGroup,
  TypeORMGroupRole,
  TypeORMUserGroup,
  TypeORMDeadManSwitch,
  TypeORMEmailReminder,
  TypeORMTrustedDevice,
  TypeORMPendingMfaApproval,
  TypeORMAuthenticatorChallenge,
  TypeORMMagicLinkToken,
  TypeORMEmailConfirmationToken,
  TypeORMSignupInviteLink,
  TypeORMSignupInviteUse,
  TypeORMEmergencyAccessInvitation,
  TypeORMCacheEntry,
  TypeORMSharedVaultUser,
  TypeORMInviteEventOutbox,
]

export class AppDataSource {
  private _dataSource: DataSource | undefined

  constructor(
    private configuration: {
      env: Env
      runMigrations: boolean
    },
  ) {}

  getRepository<Entity extends ObjectLiteral>(target: EntityTarget<Entity>): Repository<Entity> {
    if (!this._dataSource) {
      throw new Error('DataSource not initialized')
    }

    return this._dataSource.getRepository(target)
  }

  async initialize(): Promise<void> {
    await this.dataSource.initialize()
  }

  get dataSource(): DataSource {
    if (this._dataSource) {
      return this._dataSource
    }

    this.configuration.env.load()

    const isConfiguredForMySQL = this.configuration.env.get('DB_TYPE') === 'mysql'

    const maxQueryExecutionTime = this.configuration.env.get('DB_MAX_QUERY_EXECUTION_TIME', true)
      ? +this.configuration.env.get('DB_MAX_QUERY_EXECUTION_TIME', true)
      : 45_000

    const commonDataSourceOptions = {
      maxQueryExecutionTime,
      entities: AUTH_TYPEORM_ENTITIES,
      // SRN_MIGRATIONS_DIR lets the standalone server binary point migrations at
      // a real on-disk folder next to the executable (the bundled __dirname is a
      // read-only pkg snapshot whose glob is unreliable). Falls back to the
      // normal in-package path when unset.
      migrations: [
        `${process.env.SRN_MIGRATIONS_DIR ?? __dirname + '/../../migrations'}/${isConfiguredForMySQL ? 'mysql' : 'sqlite'}/*.js`,
      ],
      migrationsRun: this.configuration.runMigrations,
      logging: databaseLogLevels(this.configuration.env.get('DB_DEBUG_LEVEL', true)),
    }

    if (isConfiguredForMySQL) {
      const inReplicaMode = this.configuration.env.get('DB_REPLICA_HOST', true) ? true : false

      const replicationConfig = {
        master: {
          host: this.configuration.env.get('DB_HOST'),
          port: parseInt(this.configuration.env.get('DB_PORT')),
          username: this.configuration.env.get('DB_USERNAME'),
          password: this.configuration.env.get('DB_PASSWORD'),
          database: this.configuration.env.get('DB_DATABASE'),
        },
        slaves: [
          {
            host: this.configuration.env.get('DB_REPLICA_HOST', true),
            port: parseInt(this.configuration.env.get('DB_PORT')),
            username: this.configuration.env.get('DB_USERNAME'),
            password: this.configuration.env.get('DB_PASSWORD'),
            database: this.configuration.env.get('DB_DATABASE'),
          },
        ],
        removeNodeErrorCount: 10,
        restoreNodeTimeout: 5,
      }

      const mySQLDataSourceOptions: Extract<DataSourceOptions, { type: 'mysql' | 'mariadb' }> = {
        ...commonDataSourceOptions,
        type: 'mysql',
        charset: 'utf8mb4',
        supportBigNumbers: true,
        bigNumberStrings: false,
        replication: inReplicaMode ? replicationConfig : undefined,
        host: inReplicaMode ? undefined : this.configuration.env.get('DB_HOST'),
        port: inReplicaMode ? undefined : parseInt(this.configuration.env.get('DB_PORT')),
        username: inReplicaMode ? undefined : this.configuration.env.get('DB_USERNAME'),
        password: inReplicaMode ? undefined : this.configuration.env.get('DB_PASSWORD'),
        database: inReplicaMode ? undefined : this.configuration.env.get('DB_DATABASE'),
        // Standard Red Notes: sane, bounded connection pool (env-overridable) plus
        // TCP keep-alive + a connect timeout so a brief DB blip fails fast and the
        // pool self-heals dead sockets instead of the process wedging on a stalled
        // connection. Connection target/credentials are unchanged.
        poolSize: this.configuration.env.get('DB_CONNECTION_LIMIT', true)
          ? +this.configuration.env.get('DB_CONNECTION_LIMIT', true)
          : 20,
        extra: {
          waitForConnections: true,
          connectTimeout: 10_000,
          enableKeepAlive: true,
          keepAliveInitialDelay: 10_000,
        },
      }

      this._dataSource = new DataSource(mySQLDataSourceOptions)
    } else {
      const sqliteDataSourceOptions: Extract<DataSourceOptions, { type: 'better-sqlite3' }> = {
        ...commonDataSourceOptions,
        type: 'better-sqlite3',
        database: this.configuration.env.get('DB_SQLITE_DATABASE_PATH'),
        enableWAL: true,
        prepareDatabase: (database) => database.pragma('busy_timeout = 5000'),
      }

      this._dataSource = new DataSource(sqliteDataSourceOptions)
    }

    return this._dataSource
  }
}
