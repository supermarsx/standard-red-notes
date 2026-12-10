import { MigrationInterface, QueryRunner } from 'typeorm'

export class EmailReminderLocale1795996800002 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE email_reminders ADD COLUMN locale varchar(16) NULL')
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE email_reminders DROP COLUMN locale')
  }
}
