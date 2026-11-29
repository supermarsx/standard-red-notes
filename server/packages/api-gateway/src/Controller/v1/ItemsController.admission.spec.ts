import { Request, Response } from 'express'
import { EventEmitter } from 'events'
import { HttpSyncAdmission } from '../../Service/Sync/HttpSyncAdmission'
import { ItemsController } from './ItemsController'

describe('HTTP sync admission', () => {
  it('bounds validation and parsing while allowing a second credential to enter', () => {
    const ingress = new HttpSyncAdmission(2, 1).ingress()
    const send = (authorization: string) => {
      const response = Object.assign(new EventEmitter(), {
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
        setHeader: jest.fn(),
      })
      const next = jest.fn()
      ingress({ headers: { authorization } } as Request, response as unknown as Response, next)
      return { response, next }
    }
    const first = send('one')
    expect(first.next).toHaveBeenCalledTimes(1)
    expect(send('one').response.status).toHaveBeenCalledWith(429)
    expect(send('two').next).toHaveBeenCalledTimes(1)
    expect(send('three').response.status).toHaveBeenCalledWith(503)
    first.response.emit('close')
    expect(send('one').next).toHaveBeenCalledTimes(1)
  })
  it('keeps room for another account and returns capacity when a downstream call fails', async () => {
    let rejectFirst!: (error: Error) => void
    let resolveSecond!: () => void
    const proxy = {
      callSyncingServer: jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<void>((_, reject) => {
              rejectFirst = reject
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              resolveSecond = resolve
            }),
        )
        .mockResolvedValue(undefined),
    }
    const admission = new HttpSyncAdmission(2, 1)
    const controller = new ItemsController(
      proxy as never,
      { resolveEndpointOrMethodIdentifier: jest.fn() } as never,
      admission,
    )
    const request = { body: {} } as Request
    function response(userUuid: string): Response {
      return {
        locals: { user: { uuid: userUuid } },
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
        setHeader: jest.fn(),
      } as unknown as Response
    }
    const first = controller.sync(request, response('one'))
    const busyAccount = response('one')
    await controller.sync(request, busyAccount)
    expect(busyAccount.status).toHaveBeenCalledWith(429)
    expect(busyAccount.setHeader).toHaveBeenCalledWith('Retry-After', '1')
    const second = controller.sync(request, response('two'))
    const busyInstance = response('three')
    await controller.sync(request, busyInstance)
    expect(busyInstance.status).toHaveBeenCalledWith(503)
    expect(proxy.callSyncingServer).toHaveBeenCalledTimes(2)
    rejectFirst(new Error('dependency unavailable'))
    await expect(first).rejects.toThrow('dependency unavailable')
    await controller.sync(request, response('one'))
    resolveSecond()
    await second
    await controller.sync(request, response('two'))
    expect(proxy.callSyncingServer).toHaveBeenCalledTimes(4)
  })
})
