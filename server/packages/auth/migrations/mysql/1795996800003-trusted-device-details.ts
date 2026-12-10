import { MigrationInterface, QueryRunner } from 'typeorm'

export class TrustedDeviceDetails1795996800003 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE trusted_devices ADD COLUMN device_details text NULL')
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE trusted_devices DROP COLUMN device_details')
  }
}
