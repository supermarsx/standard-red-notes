import { MigrationInterface, QueryRunner } from 'typeorm'

export class ContactDiscovery1795996800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE contact_discovery_profiles (
      user_uuid varchar(36) PRIMARY KEY NOT NULL, mode varchar(12) NOT NULL,
      collaboration_id varchar(1024) NOT NULL, attempts integer NOT NULL DEFAULT 0, attempt_day bigint NOT NULL DEFAULT 0,
      FOREIGN KEY (user_uuid) REFERENCES users(uuid) ON DELETE CASCADE
    )`)
    await runner.query(`CREATE TABLE contact_discovery_requests (
      sender_uuid varchar(36) NOT NULL, recipient_uuid varchar(36) NOT NULL, state varchar(12) NOT NULL,
      created_at bigint NOT NULL, PRIMARY KEY (sender_uuid, recipient_uuid),
      FOREIGN KEY (sender_uuid) REFERENCES users(uuid) ON DELETE CASCADE,
      FOREIGN KEY (recipient_uuid) REFERENCES users(uuid) ON DELETE CASCADE
    )`)
    await runner.query(
      'CREATE INDEX contact_discovery_inbox ON contact_discovery_requests (recipient_uuid, created_at)',
    )
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE contact_discovery_requests')
    await runner.query('DROP TABLE contact_discovery_profiles')
  }
}
