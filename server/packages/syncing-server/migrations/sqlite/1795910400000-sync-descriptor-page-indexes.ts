import { MigrationInterface, QueryRunner } from 'typeorm'

export class SyncDescriptorPageIndexes1795910400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE INDEX items_user_sync_page ON items (user_uuid, updated_at_timestamp, uuid, deleted, content_size, shared_vault_uuid)',
    )
    await queryRunner.query(
      'CREATE INDEX items_vault_sync_page ON items (shared_vault_uuid, updated_at_timestamp, uuid, deleted, content_size)',
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX items_vault_sync_page')
    await queryRunner.query('DROP INDEX items_user_sync_page')
  }
}
