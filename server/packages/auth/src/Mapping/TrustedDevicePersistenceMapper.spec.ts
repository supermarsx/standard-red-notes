import 'reflect-metadata'
import { DataSource } from 'typeorm'

import { trustedDevices1718700000000 } from '../../migrations/sqlite/1718700000000-trusted_devices'
import { TrustedDeviceDetails1795996800003 } from '../../migrations/sqlite/1795996800003-trusted-device-details'
import { TrustedDevice } from '../Domain/TrustedDevice/TrustedDevice'
import { TypeORMTrustedDevice } from '../Infra/TypeORM/TypeORMTrustedDevice'
import { TrustedDeviceHttpMapper } from './TrustedDeviceHttpMapper'
import { TrustedDevicePersistenceMapper } from './TrustedDevicePersistenceMapper'

it('preserves old trusted devices and returns generated label details after saving and reloading', async () => {
  const source = await new DataSource({
    type: 'better-sqlite3',
    database: ':memory:',
    entities: [TypeORMTrustedDevice],
  }).initialize()
  const runner = source.createQueryRunner()
  const oldId = '11111111-1111-4111-8111-111111111111'
  const userUuid = '22222222-2222-4222-8222-222222222222'
  const migration = new TrustedDeviceDetails1795996800003()
  try {
    await new trustedDevices1718700000000().up(runner)
    await runner.query(
      'INSERT INTO trusted_devices (uuid, user_uuid, hashed_token, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      [oldId, userUuid, 'legacy-hash', 'Work laptop', 0, 1000],
    )
    await migration.up(runner)

    const repository = source.getRepository(TypeORMTrustedDevice)
    const persistence = new TrustedDevicePersistenceMapper()
    const http = new TrustedDeviceHttpMapper()
    const legacy = persistence.toDomain(await repository.findOneByOrFail({ uuid: oldId }))
    const legacyResponse = http.toProjection(legacy)
    expect(legacyResponse.label).toBe('Work laptop')
    expect(legacyResponse).not.toHaveProperty('deviceDetails')

    const deviceDetails = { client: 'Chrome', os: 'Linux' }
    const generated = TrustedDevice.create({
      ...legacy.props,
      label: 'Chrome on Linux',
      deviceDetails,
    }).getValue()
    const saved = await repository.save(persistence.toProjection(generated))
    const stored = persistence.toDomain(await repository.findOneByOrFail({ uuid: saved.uuid }))
    const response = http.toProjection(stored)
    expect(response).toMatchObject({ label: 'Chrome on Linux', deviceDetails })
    expect(response).not.toHaveProperty('hashedToken')

    await migration.down(runner)
    expect(await runner.query('SELECT label FROM trusted_devices WHERE uuid = ?', [oldId])).toEqual([
      { label: 'Work laptop' },
    ])
  } finally {
    await runner.release()
    await source.destroy()
  }
})
