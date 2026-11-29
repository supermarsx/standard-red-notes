import { AxiosInstance } from 'axios'
import { ServiceProxyInterface } from '../Proxy/ServiceProxyInterface'

export async function validateSessionOverHttp(
  client: AxiosInstance,
  authServerUrl: string,
  timeoutMs: number,
  dto: Parameters<ServiceProxyInterface['validateSession']>[0],
): ReturnType<ServiceProxyInterface['validateSession']> {
  // A wall-clock deadline also covers time waiting for a socket and responses
  // that continue sending bytes without completing session validation.
  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let stringOfCookies = ''
    for (const cookieName of dto.cookies?.keys() ?? []) {
      for (const cookieValue of dto.cookies?.get(cookieName) as string[]) {
        stringOfCookies += `${cookieName}=${cookieValue}; `
      }
    }

    const authResponse = await client.request({
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Cookie: stringOfCookies.trim(),
        'x-snjs-version': dto.requestMetadata.snjs,
        'x-application-version': dto.requestMetadata.application,
        'x-origin-user-agent': dto.requestMetadata.userAgent,
        'x-origin-sec-ch-ua': dto.requestMetadata.secChUa,
        'x-origin-ip': dto.requestMetadata.ip,
        'x-origin-url': dto.requestMetadata.url,
        'x-origin-method': dto.requestMetadata.method,
      },
      data: {
        authTokenFromHeaders: dto.headers.authorization,
        sharedVaultOwnerContext: dto.headers.sharedVaultOwnerContext,
      },
      validateStatus: (status: number) => {
        return status >= 200 && status < 500
      },
      signal: controller.signal,
      url: `${authServerUrl}/sessions/validate`,
    })

    return {
      status: authResponse.status,
      data: authResponse.data,
      headers: {
        contentType: authResponse.headers['content-type'] as string,
      },
    }
  } catch (error) {
    if (controller.signal.aborted) {
      throw Object.assign(new Error('Session validation timed out'), { code: 'ETIMEDOUT' })
    }
    throw error
  } finally {
    clearTimeout(deadline)
  }
}
