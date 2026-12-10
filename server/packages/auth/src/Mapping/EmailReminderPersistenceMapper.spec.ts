import 'reflect-metadata'
import { DataSource } from 'typeorm'

import { emailReminders1718700000000 } from '../../migrations/sqlite/1718700000000-email_reminders'
import { EmailReminderLocale1795996800002 } from '../../migrations/sqlite/1795996800002-email-reminder-locale'
import { EmailReminder } from '../Domain/EmailReminder/EmailReminder'
import { TypeORMEmailReminder } from '../Infra/TypeORM/TypeORMEmailReminder'
import { EmailReminderPersistenceMapper } from './EmailReminderPersistenceMapper'

it('preserves existing reminders through the locale migration and round-trips the saved language', async () => {
  const source = await new DataSource({
    type: 'better-sqlite3',
    database: ':memory:',
    entities: [TypeORMEmailReminder],
  }).initialize()
  const runner = source.createQueryRunner()
  const oldId = '11111111-1111-4111-8111-111111111111'
  const userUuid = '22222222-2222-4222-8222-222222222222'
  const dueAt = Date.parse('2026-12-10T12:00:00Z')
  const migration = new EmailReminderLocale1795996800002()
  try {
    await new emailReminders1718700000000().up(runner)
    await runner.query(
      'INSERT INTO email_reminders (uuid, user_uuid, due_at, message, sent, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [oldId, userUuid, dueAt, 'Original reminder', 0, dueAt],
    )
    await migration.up(runner)

    const repository = source.getRepository(TypeORMEmailReminder)
    const mapper = new EmailReminderPersistenceMapper()
    const legacy = mapper.toDomain(await repository.findOneByOrFail({ uuid: oldId }))
    expect(legacy.props).toMatchObject({ userUuid, dueAt, message: 'Original reminder' })
    expect(legacy.props.locale).toBeUndefined()

    const localized = EmailReminder.create({ ...legacy.props, message: 'Telefonar', locale: 'pt-PT' }).getValue()
    const record = await repository.save(mapper.toProjection(localized))
    expect(mapper.toDomain(await repository.findOneByOrFail({ uuid: record.uuid })).props.locale).toBe('pt-PT')

    await migration.down(runner)
    expect(await runner.hasColumn('email_reminders', 'locale')).toBe(false)
    expect(await runner.query('SELECT message FROM email_reminders WHERE uuid = ?', [oldId])).toEqual([
      { message: 'Original reminder' },
    ])
  } finally {
    await runner.release()
    await source.destroy()
  }
})
