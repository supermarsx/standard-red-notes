import { runSharedSqliteTransaction } from '@standardrednotes/domain-core'
import { ObjectLiteral, QueryRunner, Repository } from 'typeorm'

/** Authorization-sensitive reads must observe committed revocations. A command
 * already owns a primary runner, so keep its view and its connection budget. */
export async function readFromPrimary<Entity extends ObjectLiteral, T>(
  repository: Repository<Entity>,
  read: (runner?: QueryRunner) => Promise<T>,
): Promise<T> {
  if (repository.queryRunner) {
    return read(repository.queryRunner)
  }
  const source = repository.manager.dataSource
  if (!source.driver.isReplicated) {
    if (source.options.type === 'better-sqlite3') {
      // SQLite shares a single connection. An unrelated reader must wait for
      // in-flight membership writes to commit or roll back on that connection.
      return runSharedSqliteTransaction(source, String(source.options.database), () => read())
    }
    return read()
  }
  const runner = source.createQueryRunner('master')
  try {
    return await read(runner)
  } finally {
    await runner.release()
  }
}
