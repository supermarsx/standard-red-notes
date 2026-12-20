import { DataSource, EntityManager, ObjectLiteral, QueryRunner, Repository } from 'typeorm'
import type { IsolationLevel } from 'typeorm/driver/types/IsolationLevel'
import { runSharedSqliteTransaction, sharedSqliteTransactionQueueStatsForTesting } from '@standardrednotes/domain-core'

export interface AuthTypeORMTransactionQueueStats {
  activeQueueKeyCount: number
  sqliteFileQueueCount: number
}

export const authTypeORMTransactionQueueStatsForTesting = sharedSqliteTransactionQueueStatsForTesting

/** Auth and syncing share the per-file SQLite queue even with separate
 * DataSources. MySQL retains its normal pool concurrency. No external I/O may
 * occur while the transaction callback is held. */
export function runAuthTypeORMTransaction<T>(
  dataSource: DataSource,
  transaction: (manager: EntityManager) => Promise<T>,
  isolationLevel?: IsolationLevel,
): Promise<T> {
  const execute = () =>
    isolationLevel === undefined
      ? dataSource.transaction(transaction)
      : dataSource.transaction(isolationLevel, transaction)
  if (dataSource.options.type !== 'better-sqlite3') {
    return execute()
  }
  return runSharedSqliteTransaction(dataSource, String(dataSource.options.database), execute)
}

/** Authorization reads must see primary state, including any active transaction. */
export async function readAuthFromPrimary<Entity extends ObjectLiteral, T>(
  repository: Repository<Entity>,
  read: (runner: QueryRunner) => Promise<T>,
): Promise<T> {
  if (repository.queryRunner) {
    return read(repository.queryRunner)
  }
  const source = repository.manager.dataSource
  const execute = async () => {
    const runner = source.createQueryRunner('master')
    try {
      return await read(runner)
    } finally {
      await runner.release()
    }
  }
  if (source.options.type === 'better-sqlite3') {
    return runSharedSqliteTransaction(source, String(source.options.database), execute)
  }
  return execute()
}
