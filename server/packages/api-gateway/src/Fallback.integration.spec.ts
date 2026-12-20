import 'reflect-metadata'

import * as http from 'http'
import { AddressInfo } from 'net'
import { promises as fs } from 'fs'
import * as os from 'os'
import * as path from 'path'
import { Request, Response } from 'express'
import { Container } from 'inversify'
import { controller, httpGet, InversifyExpressServer } from 'inversify-express-utils'
import { EMAIL_LOCALES } from '@standardrednotes/domain-core'

import { TYPES } from './Bootstrap/Types'
import { registerCaldavRoutes } from './Caldav/registerCaldavRoutes'
import { CaldavService } from './Service/Caldav/CaldavService'
import { CaldavTokenStore } from './Service/Caldav/CaldavTokenStore'
import { CalendarProjectionStore } from './Service/Caldav/CalendarProjectionStore'
import { PublishedCalendarStore } from './Service/Caldav/PublishedCalendarStore'
import { createFallbackHandler } from './Controller/FallbackController'

// Boot-mounted dual gate for the post-build welcome/404 fallback (t57).
//
// The former root @controller('') Legacy/FallbackController were INERT (their empty
// base collapsed to a never-matching '//{*splat}' under Express 5), so unmatched
// requests fell through to Express's default `Cannot GET /path` HTML. t57 replaces
// them with a POST-BUILD app.use() handler (createFallbackHandler) mounted AFTER
// server.build() — i.e. after the inversify controller router — so it catches only
// genuinely-unmatched requests and cannot shadow anything.
//
// This spec boots a REAL InversifyExpressServer (ephemeral port, real Node http) that
// mirrors the fixed bin/server.ts wiring: CalDAV registered in setConfig (BEFORE
// build()), real /healthcheck + /v1 + /v2 controllers, then the post-build
// fallback. It asserts BOTH directions:
//   (a) genuinely-unmatched -> the fallback (welcome HTML for GET /, JSON 404 else),
//       NOT Express's default `Cannot GET`.
//   (b) every legitimate route STILL reaches its own handler (the /healthcheck, /v1
//       and /v2 controllers, plus the pre-build /dav 401), NOT
//       the fallback — i.e. no new shadowing.

const HEALTH_SENTINEL = 'HEALTH-OK-SENTINEL'
const V1_SENTINEL = 'V1-OK-SENTINEL'
const V2_SENTINEL = 'V2-OK-SENTINEL'

@controller('/healthcheck')
class SpecHealthController {
  @httpGet('/')
  public health(_request: Request, response: Response): void {
    response.status(200).send(HEALTH_SENTINEL)
  }
}
void SpecHealthController

@controller('/v1/spec')
class SpecV1Controller {
  @httpGet('/ping')
  public ping(_request: Request, response: Response): void {
    response.status(200).send(V1_SENTINEL)
  }
}
void SpecV1Controller

@controller('/v2/spec')
class SpecV2Controller {
  @httpGet('/ping')
  public ping(_request: Request, response: Response): void {
    response.status(200).send(V2_SENTINEL)
  }
}
void SpecV2Controller

interface HttpResult {
  status: number
  body: string
  headers: http.IncomingHttpHeaders
}

async function buildContainer(dir: string): Promise<Container> {
  const container = new Container()

  // Real CaldavService, feature ENABLED — a request without credentials hits the
  // router's own 401 Basic-auth challenge (an unmistakable router signal).
  const caldavTokenStore = new CaldavTokenStore(path.join(dir, 'caldav-tokens.json'))
  const publishedStore = new PublishedCalendarStore(path.join(dir, 'caldav-published.json'))
  const caldavService = new CaldavService(
    true,
    caldavTokenStore,
    publishedStore,
    new CalendarProjectionStore(path.join(dir, 'caldav-projection.json')),
  )
  container.bind(TYPES.ApiGateway_CaldavService).toConstantValue(caldavService)
  container.bind(TYPES.ApiGateway_CALDAV_BASE_PATH).toConstantValue('/dav')

  return container
}

function urlWhenListening(server: http.Server): Promise<string> {
  return new Promise((resolve) => {
    const done = (): void => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
    if (server.listening) {
      done()
    } else {
      server.once('listening', done)
    }
  })
}

function requestOf(
  baseUrl: string,
  method: string,
  routePath: string,
  headers?: http.OutgoingHttpHeaders,
): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = http.request(`${baseUrl}${routePath}`, { method, headers }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode as number, body, headers: res.headers }))
    })
    req.on('error', reject)
    req.end()
  })
}

describe.each([
  {
    welcomePage: 'gateway',
    english: 'Welcome to the Standard Red Notes server infrastructure',
    arabic: 'مرحبًا بك في البنية التحتية لخوادم Standard Red Notes',
  },
  {
    welcomePage: 'homeServer',
    english: 'Your home server is up and running!',
    arabic: 'خادمك المنزلي يعمل الآن!',
  },
] as const)('post-build $welcomePage welcome/404 fallback (boot-mounted)', ({ welcomePage, english, arabic }) => {
  let dir: string
  let server: http.Server
  let baseUrl: string

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fallback-'))

    const container = await buildContainer(dir)
    const inversifyServer = new InversifyExpressServer(container)

    // Mirror production: only the genuine boot-mounted DAV route precedes build.
    inversifyServer.setConfig((app) => {
      registerCaldavRoutes(app, container)
    })

    const app = await inversifyServer.build()

    // The fix: post-build fallback, AFTER the controller router (exactly as the
    // production entrypoint wires it).
    app.use(createFallbackHandler({ welcomePage }))

    server = app.listen(0)
    baseUrl = await urlWhenListening(server)
  })

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await fs.rm(dir, { recursive: true, force: true })
  })

  // (a) genuinely-unmatched requests reach the fallback.

  it('serves the welcome HTML at GET / (not Express default, not 404)', async () => {
    const result = await requestOf(baseUrl, 'GET', '/')
    expect(result.status).toBe(200)
    expect(result.body).toContain(english)
    expect(result.headers['content-language']).toBe('en-US')
    expect(result.body).not.toContain('Cannot GET')
  })

  it('serves HTML in every supported language and varies the response by Accept-Language', async () => {
    const defaultPage = await requestOf(baseUrl, 'GET', '/')
    for (const locale of EMAIL_LOCALES) {
      const { status, headers, body } = await requestOf(baseUrl, 'GET', '/', { 'Accept-Language': locale })
      expect(status).toBe(200)
      expect(headers['content-language']).toBe(locale)
      expect(headers.vary).toContain('Accept-Language')
      expect(body).toContain('Standard Red Notes')
      expect(body).toContain(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">`)
      if (locale !== 'en-GB' && locale !== 'en-US') {
        expect(body.split('<body>')[1]).not.toBe(defaultPage.body.split('<body>')[1])
      }
    }
  })

  it('honors language priorities and uses English when none of the requested languages are supported', async () => {
    const localized = await requestOf(baseUrl, 'GET', '/', { 'Accept-Language': 'es;q=0.3, ar;q=0.9' })
    expect(localized.headers['content-language']).toBe('ar')
    expect(localized.body).toContain(arabic)

    const unsupported = await requestOf(baseUrl, 'GET', '/', { 'Accept-Language': 'zz-ZZ' })
    expect(unsupported.headers['content-language']).toBe('en-US')
    expect(unsupported.body).toContain(english)
  })

  it('serves a JSON 404 for an unmatched path (not Express default `Cannot GET`)', async () => {
    const result = await requestOf(baseUrl, 'GET', '/definitely/not/a/route', { 'Accept-Language': 'ar' })
    expect(result.status).toBe(404)
    expect(result.headers['content-type']).toMatch(/application\/json/)
    expect(JSON.parse(result.body)).toEqual({ error: { message: 'Not Found' } })
    expect(result.body).not.toContain('Cannot GET')
  })

  it('serves a JSON 404 for a non-GET request to / (welcome is GET-only)', async () => {
    const result = await requestOf(baseUrl, 'POST', '/')
    expect(result.status).toBe(404)
    expect(JSON.parse(result.body)).toEqual({ error: { message: 'Not Found' } })
  })

  // (b) every legitimate route still reaches its own handler — no new shadowing.

  it('reaches the /healthcheck controller (200), not the fallback', async () => {
    const result = await requestOf(baseUrl, 'GET', '/healthcheck')
    expect(result.status).toBe(200)
    expect(result.body).toBe(HEALTH_SENTINEL)
  })

  it('reaches a /v1 controller route (200), not the fallback', async () => {
    const result = await requestOf(baseUrl, 'GET', '/v1/spec/ping')
    expect(result.status).toBe(200)
    expect(result.body).toBe(V1_SENTINEL)
  })

  it('reaches a /v2 controller route (200), not the fallback', async () => {
    const result = await requestOf(baseUrl, 'GET', '/v2/spec/ping')
    expect(result.status).toBe(200)
    expect(result.body).toBe(V2_SENTINEL)
  })

  it('reaches the pre-build CalDAV router (401 Basic challenge), not the fallback', async () => {
    const result = await requestOf(baseUrl, 'OPTIONS', '/dav/')
    expect(result.status).toBe(401)
    expect(result.headers['www-authenticate']).toMatch(/Basic/)
    expect(result.body).not.toContain('Not Found')
  })

  it('has no legacy same-origin Workflows-UI proxy route', async () => {
    const result = await requestOf(baseUrl, 'GET', '/workflows-ui/')
    expect(result.status).toBe(404)
    expect(result.headers['content-type']).toMatch(/application\/json/)
    expect(JSON.parse(result.body)).toEqual({ error: { message: 'Not Found' } })
  })
})
