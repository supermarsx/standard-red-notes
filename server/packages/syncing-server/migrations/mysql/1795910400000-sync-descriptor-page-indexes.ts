import { MigrationInterface, QueryRunner } from 'typeorm'

export class SyncDescriptorPageIndexes1795910400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE items ' +
        'ADD INDEX items_user_sync_page (user_uuid, updated_at_timestamp, uuid, deleted, content_size, shared_vault_uuid), ' +
        'ADD INDEX items_vault_sync_page (shared_vault_uuid, updated_at_timestamp, uuid, deleted, content_size), ' +
        'ALGORITHM=INPLACE, LOCK=NONE',
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE items DROP INDEX items_user_sync_page, DROP INDEX items_vault_sync_page, ALGORITHM=INPLACE, LOCK=NONE',
    )
  }
}
