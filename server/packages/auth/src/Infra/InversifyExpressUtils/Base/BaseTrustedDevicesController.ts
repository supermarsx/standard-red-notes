import { ControllerContainerInterface } from '@standardrednotes/domain-core'
import { Request, Response } from 'express'

import { TrustedDevicesController } from '../../../Controller/TrustedDevicesController'
import { BaseHttpController, results } from 'inversify-express-utils'
import { ResponseLocals } from '../ResponseLocals'
import type { TrustedDeviceDetails } from '../../../Domain/TrustedDevice/TrustedDeviceProps'

function readDeviceDetails(value: unknown): TrustedDeviceDetails | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  const { client, os } = value as Record<string, unknown>
  const labelPart = (part: unknown) => (typeof part === 'string' ? part.trim().slice(0, 128) || undefined : undefined)
  return { client: labelPart(client), os: labelPart(os) }
}

export class BaseTrustedDevicesController extends BaseHttpController {
  constructor(
    protected trustedDevicesController: TrustedDevicesController,
    private controllerContainer?: ControllerContainerInterface,
  ) {
    super()

    if (this.controllerContainer !== undefined) {
      this.controllerContainer.register('auth.trustedDevices.list', this.list.bind(this))
      this.controllerContainer.register('auth.trustedDevices.create', this.create.bind(this))
      this.controllerContainer.register('auth.trustedDevices.delete', this.delete.bind(this))
    }
  }

  async list(_request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    const result = await this.trustedDevicesController.list({
      userUuid: locals.user.uuid,
    })

    return this.json(result.data, result.status)
  }

  async create(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    const body = request.body as { label?: unknown; deviceDetails?: unknown } | undefined
    const suppliedLabel = typeof body?.label === 'string' ? body.label.trim() : ''
    const sessionLabel = locals.session?.device_info
    const [client, os] = sessionLabel?.split(' on ', 2) ?? []
    const fallbackDetails = {
      client: client === 'Unknown Client' || client === 'Unknown OS' ? undefined : client,
      os: os === 'Unknown OS' ? undefined : os,
    }

    const result = await this.trustedDevicesController.create({
      userUuid: locals.user.uuid,
      label: suppliedLabel || sessionLabel || 'Trusted device',
      deviceDetails: readDeviceDetails(body?.deviceDetails) ?? (suppliedLabel ? undefined : fallbackDetails),
    })

    return this.json(result.data, result.status)
  }

  async delete(request: Request, response: Response): Promise<results.JsonResult> {
    const locals = response.locals as ResponseLocals

    const result = await this.trustedDevicesController.delete({
      userUuid: locals.user.uuid,
      deviceId: request.params.deviceId as string,
    })

    return this.json(result.data, result.status)
  }
}
