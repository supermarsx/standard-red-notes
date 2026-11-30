import { MigrationInterface, QueryRunner } from 'typeorm'

export class ContactDiscoveryAvatars1795996800001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE contact_discovery_profiles ADD COLUMN avatar_data text NULL')
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE contact_discovery_profiles DROP COLUMN avatar_data')
  }
}
