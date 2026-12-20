import 'reflect-metadata'

import { Request, Response } from 'express'
import { SettingName } from '@standardrednotes/domain-core'

import { ReminderDeliveryController } from './ReminderDeliveryController'
import { ReminderDeliveryService } from '../../Service/ReminderDelivery/ReminderDeliveryService'

describe('ReminderDeliveryController', () => {
  let service: jest.Mocked<ReminderDeliveryService>
  let jsonMock: jest.Mock
  let statusMock: jest.Mock

  const makeController = () => new ReminderDeliveryController(service as unknown as ReminderDeliveryService)

  const responseWith = (settings?: Record<string, unknown>): Response => {
    jsonMock = jest.fn()
    statusMock = jest.fn(() => ({ json: jsonMock }))
    return {
      locals: { user: { uuid: 'user-1' }, settings },
      json: jsonMock,
      status: statusMock,
    } as unknown as Response
  }

  const allowed = { [SettingName.NAMES.ReminderDeliveryEnabled]: 'true' }

  beforeEach(() => {
    service = {
      isEnabled: jest.fn().mockReturnValue(true),
      publish: jest.fn(),
      unpublish: jest.fn(),
      listReminders: jest.fn(),
      getConfig: jest.fn(),
      setConfig: jest.fn(),
      optOut: jest.fn().mockResolvedValue({ alreadyDispatched: false }),
    } as unknown as jest.Mocked<ReminderDeliveryService>
  })

  describe('config', () => {
    it('reports available only when env enabled AND user allowed', async () => {
      await makeController().config({} as Request, responseWith(allowed))
      expect(jsonMock).toHaveBeenCalledWith({ reminderDeliveryEnabled: true, allowed: true, available: true })
    })

    it('fails closed (not allowed) when settings are absent', async () => {
      await makeController().config({} as Request, responseWith(undefined))
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ allowed: false, available: false }))
    })

    it('reports not available when env disabled even if allowed', async () => {
      service.isEnabled.mockReturnValue(false)
      await makeController().config({} as Request, responseWith(allowed))
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ reminderDeliveryEnabled: false, available: false }),
      )
    })
  })

  describe('gating', () => {
    it('list refuses with 403 when the env master switch is off', async () => {
      service.isEnabled.mockReturnValue(false)
      await makeController().list({} as Request, responseWith(allowed))
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(service.listReminders).not.toHaveBeenCalled()
    })

    it('list refuses with 403 when the user is not allowed', async () => {
      await makeController().list({} as Request, responseWith({ [SettingName.NAMES.ReminderDeliveryEnabled]: 'false' }))
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(service.listReminders).not.toHaveBeenCalled()
    })

    it('publish fails closed when settings are absent', async () => {
      await makeController().publish(
        { body: { id: 'r1', message: 'x', dueAtUtc: '2026-06-25T12:00:00.000Z' } } as Request,
        responseWith(undefined),
      )
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(service.publish).not.toHaveBeenCalled()
    })
  })

  describe('list', () => {
    it('returns the user reminders when enabled and allowed', async () => {
      service.listReminders.mockResolvedValue([])
      await makeController().list({} as Request, responseWith(allowed))
      expect(service.listReminders).toHaveBeenCalledWith('user-1')
      expect(jsonMock).toHaveBeenCalledWith({ reminders: [] })
    })
  })

  describe('optOut', () => {
    it('revokes delivery even after both normal feature gates are off', async () => {
      service.isEnabled.mockReturnValue(false)

      await makeController().optOut({} as Request, responseWith(undefined))

      expect(service.optOut).toHaveBeenCalledWith('user-1')
      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({ optedOut: true, alreadyDispatched: false })
    })

    it('exposes an irreversible provider-accepted dispatch while completing opt-out', async () => {
      service.optOut.mockResolvedValue({ alreadyDispatched: true })

      await makeController().optOut({} as Request, responseWith(undefined))

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({ optedOut: true, alreadyDispatched: true })
    })

    it('reports an in-flight conflict without claiming opt-out succeeded', async () => {
      service.optOut.mockRejectedValue(new Error('A reminder is already in flight.'))

      await makeController().optOut({} as Request, responseWith(undefined))

      expect(statusMock).toHaveBeenCalledWith(409)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'reminder-delivery-in-flight' }) }),
      )
      expect(jsonMock).not.toHaveBeenCalledWith({ optedOut: true })
    })

    it('redacts infrastructure failures and reports temporary unavailability', async () => {
      service.optOut.mockRejectedValue(new Error('EACCES F:\\private\\published-reminders.json'))

      await makeController().optOut({} as Request, responseWith(undefined))

      expect(statusMock).toHaveBeenCalledWith(503)
      expect(JSON.stringify(jsonMock.mock.calls)).not.toContain('private')
    })
  })

  describe('publish', () => {
    it('rejects an invalid dueAtUtc with 400', async () => {
      await makeController().publish({ body: { id: 'r1', dueAtUtc: 'nope' } } as Request, responseWith(allowed))
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(service.publish).not.toHaveBeenCalled()
    })

    it('persists a valid published reminder and returns 201', async () => {
      service.publish.mockResolvedValue({
        id: 'r1',
        message: 'Call Bob',
        dueAtUtc: '2026-06-25T12:00:00.000Z',
        sent: false,
        createdAt: 1,
        updatedAt: 1,
      })
      await makeController().publish(
        { body: { id: 'r1', message: 'Call Bob', dueAtUtc: '2026-06-25T12:00:00.000Z', locale: 'pt-PT' } } as Request,
        responseWith(allowed),
      )
      expect(service.publish).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          id: 'r1',
          message: 'Call Bob',
          dueAtUtc: '2026-06-25T12:00:00.000Z',
          locale: 'pt-PT',
        }),
      )
      expect(statusMock).toHaveBeenCalledWith(201)
    })

    it('maps an already provider-accepted edit to 409', async () => {
      service.publish.mockRejectedValue(
        new Error('The reminder email was already accepted by its provider and cannot be cancelled.'),
      )

      await makeController().publish(
        { body: { id: 'r1', message: 'Edited', dueAtUtc: '2026-06-25T12:00:00.000Z' } } as Request,
        responseWith(allowed),
      )

      expect(statusMock).toHaveBeenCalledWith(409)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'reminder-delivery-in-flight' }) }),
      )
    })
  })

  describe('unpublish', () => {
    it('removes the published reminder and reports removal', async () => {
      service.unpublish.mockResolvedValue(true)
      await makeController().unpublish({ params: { id: 'r1' } } as unknown as Request, responseWith(allowed))
      expect(service.unpublish).toHaveBeenCalledWith('user-1', 'r1')
      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({ removed: true })
    })

    it('returns 404 when the reminder does not exist', async () => {
      service.unpublish.mockResolvedValue(false)
      await makeController().unpublish({ params: { id: 'nope' } } as unknown as Request, responseWith(allowed))
      expect(statusMock).toHaveBeenCalledWith(404)
    })

    it('returns 409 when a provider request already owns the reminder', async () => {
      service.unpublish.mockRejectedValue(new Error('The reminder is already in flight.'))
      await makeController().unpublish({ params: { id: 'r1' } } as unknown as Request, responseWith(allowed))
      expect(statusMock).toHaveBeenCalledWith(409)
      expect(jsonMock).not.toHaveBeenCalledWith({ removed: true })
    })

    it('returns 409 when the provider already accepted the reminder', async () => {
      service.unpublish.mockRejectedValue(
        new Error('The reminder email was already accepted by its provider and cannot be cancelled.'),
      )

      await makeController().unpublish({ params: { id: 'r1' } } as unknown as Request, responseWith(allowed))

      expect(statusMock).toHaveBeenCalledWith(409)
      expect(jsonMock).not.toHaveBeenCalledWith({ removed: true })
    })

    it('refuses with 403 when the user is not allowed', async () => {
      await makeController().unpublish(
        { params: { id: 'r1' } } as unknown as Request,
        responseWith({ [SettingName.NAMES.ReminderDeliveryEnabled]: 'false' }),
      )
      expect(statusMock).toHaveBeenCalledWith(403)
      expect(service.unpublish).not.toHaveBeenCalled()
    })
  })

  describe('setDeliveryConfig', () => {
    it('rejects an invalid channel with 400', async () => {
      await makeController().setDeliveryConfig(
        { body: { channel: 'carrier-pigeon', destination: 'x', enabled: true } } as Request,
        responseWith(allowed),
      )
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(service.setConfig).not.toHaveBeenCalled()
    })

    it('saves a valid config', async () => {
      service.setConfig.mockResolvedValue({ channel: 'telegram', destination: 'chat-1', enabled: true })
      await makeController().setDeliveryConfig(
        { body: { channel: 'telegram', destination: 'chat-1', enabled: true } } as Request,
        responseWith(allowed),
      )
      expect(service.setConfig).toHaveBeenCalledWith('user-1', {
        channel: 'telegram',
        destination: 'chat-1',
        enabled: true,
      })
    })

    it('maps an already provider-accepted config mutation to 409', async () => {
      service.setConfig.mockRejectedValue(
        new Error('The reminder email was already accepted by its provider and cannot be cancelled.'),
      )

      await makeController().setDeliveryConfig(
        { body: { channel: 'email', destination: 'new@example.com', enabled: true } } as Request,
        responseWith(allowed),
      )

      expect(statusMock).toHaveBeenCalledWith(409)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ tag: 'reminder-delivery-in-flight' }) }),
      )
    })
  })
})
