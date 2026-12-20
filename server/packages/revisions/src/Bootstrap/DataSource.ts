import { DataSource, type DataSourceOptions, EntityTarget, ObjectLiteral, Repository } from 'typeorm'
import { databaseLogLevels } from '@standardrednotes/domain-core'

import { Env } from './Env'
import { SQLRevision } from '../Infra/TypeORM/SQL/SQLRevision'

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
    this.configuration.env.load()

    const isConfiguredForMySQL = this.configuration.env.get('DB_TYPE') === 'mysql'

    const maxQueryExecutionTime = this.configuration.env.get('DB_MAX_QUERY_EXECUTION_TIME', true)
      ? +this.configuration.env.get('DB_MAX_QUERY_EXECUTION_TIME', true)
      : 45_000

    const migrationsSourceDirectoryName = isConfiguredForMySQL ? 'mysql' : 'sqlite'

    const commonDataSourceOptions = {
      maxQueryExecutionTime,
      entities: [SQLRevision],
      // SRN_MIGRATIONS_DIR override for the standalone server binary (see auth DataSource).
      migrations: [
        `${process.env.SRN_MIGRATIONS_DIR ?? __dirname + '/../../migrations'}/${migrationsSourceDirectoryName}/*.js`,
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
        // Standard Red Notes: keep the revisions service under the same
        // env-overridable connection ceiling as auth/syncing. Revisions can be
        // event-driven and bursty; a bounded pool prevents it from exhausting
        // MariaDB when the worker catches up after downtime.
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
      }

      this._dataSource = new DataSource(sqliteDataSourceOptions)
    }

    return this._dataSource
  }
}
