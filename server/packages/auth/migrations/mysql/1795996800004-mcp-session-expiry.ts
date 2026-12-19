import { MigrationInterface, QueryRunner } from 'typeorm'

export class McpSessionExpiry1795996800004 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE sessions ADD COLUMN mcp_expires_at bigint NULL')
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE sessions DROP COLUMN mcp_expires_at')
  }
}
