import { resolveWebSocketClientIp } from '../../Controller/ClientIp'
import type { RateLimitMetricsStore } from '../../Controller/RateLimitMetrics'
import {
  attachWebSocketGateway,
  resolveSyncTrafficLimits,
  type SyncTrafficLimits,
  type AdmissionProbe,
  type AttachedGateway,
  type AttachOptions,
} from '@standard-red-notes/websocket-gateway'
import type { IncomingMessage, ServerResponse } from 'http'

import type { RealtimeGatewayHealth } from '../Readiness/AggregateReadinessService'
import type { WebDeploymentMarkerReader } from '../Readiness/WebDeploymentMarker'
import { syncGateDiagnostics, type SyncGateDiagnosticsRecorder } from './SyncGateDiagnostics'
import { SyncWebSocketAccessService, syncWebSocketAccessService } from './SyncWebSocketAccessService'

export type WebSocketGatewayAttach = (options: AttachOptions) => AttachedGateway

/** What an in-process mint produced, ready for a proxy's response envelope. */
export type InProcessMintResult = { statusCode: number; json: Record<string, unknown> }

/** The locals the cross-service token middleware leaves for an authenticated call. */
export type MintLocals = { user?: { uuid?: string }; session?: { uuid?: string }; authToken?: string }

export class WebSocketGatewayAccessService {
  private provider: AttachedGateway | undefined

  setProvider(provider: AttachedGateway): void {
    this.provider = provider
  }

  clearProvider(provider?: AttachedGateway): void {
    if (!provider || this.provider === provider) {
      this.provider = undefined
    }
  }

  mintConnectionToken(request: IncomingMessage, response: ServerResponse): boolean {
    if (!this.provider) {
      return false
    }
    this.provider.handleMintToken(request, response)
    return true
  }

  /**
   * Standard Red Notes (R4): mint a connection token for an ALREADY
   * AUTHENTICATED proxy call without leaving the process. The gateway's mint
   * handler authenticates the web-client path from a forwarded `x-auth-token`
   * (the cross-service token the middleware left on `locals.authToken`), so the
   * synthetic request carries exactly that and nothing from the inbound
   * request. Returns `undefined` when no gateway is attached OR the locals are
   * incomplete, so the caller can fall back to its own answer.
   */
  mintConnectionTokenFor(locals: MintLocals): InProcessMintResult | undefined {
    if (!this.provider || !locals.user?.uuid || !locals.session?.uuid || !locals.authToken) {
      return undefined
    }

    let statusCode = 500
    let json: Record<string, unknown> = { error: { message: 'Could not reach the websockets gateway.' } }
    const capture: { writeHead(status: number): unknown; end(body?: string): void } = {
      writeHead: (status: number): unknown => {
        statusCode = status
        return capture
      },
      end: (body?: string): void => {
        try {
          json = body ? (JSON.parse(body) as Record<string, unknown>) : {}
        } catch {
          statusCode = 502
        }
      },
    }
    this.provider.handleMintToken(
      {
        headers: { 'x-auth-token': locals.authToken },
        body: { userUuid: locals.user.uuid, sessionUuid: locals.session.uuid },
      } as unknown as IncomingMessage,
      capture as unknown as ServerResponse,
    )

    return { statusCode, json }
  }

  /**
   * C9: the attached gateway's point-in-time health, for readiness and the
   * admin sync diagnostics. `undefined` when nothing is attached. Read
   * structurally so a gateway build predating `health()` still satisfies the
   * interface (it then reports as not attached, never throws).
   */
  health(): RealtimeGatewayHealth | undefined {
    const provider = this.provider as (AttachedGateway & { health?: () => RealtimeGatewayHealth }) | undefined
    return provider?.health?.()
  }

  /**
   * Standard Red Notes: the attached gateway's admission block for ONE asking
   * request, for the admin sync diagnostics. `undefined` when nothing is
   * attached — which is the NOTHING half of that block's all-or-nothing
   * contract, and the honest answer for a process holding no socket.
   *
   * Read structurally, like `health()` above, so a gateway build predating
   * `admission()` still satisfies the interface and simply reports nothing
   * instead of throwing a 500 out of a diagnostics endpoint. The return is
   * deliberately `unknown`: the caller reads it BY ALLOWLIST, so typing it as
   * the gateway's own interface here would invite a passthrough.
   */
  admission(probe: AdmissionProbe): unknown {
    const provider = this.provider as (AttachedGateway & { admission?: (p: AdmissionProbe) => unknown }) | undefined
    try {
      return provider?.admission?.(probe)
    } catch {
      // The deployment this pane exists for is the broken one. A gateway
      // mid-teardown must cost the admin endpoint its admission block, never
      // its status code, and the block's absence is already the panel's
      // "nothing reported" — so the degradation needs no second vocabulary.
      return undefined
    }
  }
}

export const webSocketGatewayAccessService = new WebSocketGatewayAccessService()

/**
 * One lifecycle owner for both standalone api-gateway and bundled HomeServer.
 * The HTTP controller only receives a provider after every gateway subsystem
 * attached successfully. During shutdown it withdraws capability/ticket access
 * before draining sockets, allowing the caller to close HTTP only afterwards.
 *
 * It is also where the admin gate's SYNC_ITEMS verdict is MEASURED, because it
 * is the one seam every host's lane passes through — see `attach()`.
 */
export class SyncWebSocketRuntime {
  private gateway: AttachedGateway | undefined
  private stopPromise: Promise<void> | undefined
  private stopDeploymentRefresh?: () => void
  private trafficTimer?: ReturnType<typeof setInterval>
  private trafficRefresh?: Promise<void>
  private trafficResolver?: () => Promise<SyncTrafficLimits>
  private trafficMetrics?: RateLimitMetricsStore
  private trafficLimits = resolveSyncTrafficLimits(process.env)

  async configureTrafficPolicy(
    resolve: () => Promise<SyncTrafficLimits>,
    metrics?: RateLimitMetricsStore,
  ): Promise<void> {
    this.trafficResolver = resolve
    this.trafficMetrics = metrics
    await this.refreshTrafficPolicy()
  }

  private async refreshTrafficPolicy(): Promise<void> {
    if (!this.trafficResolver || this.trafficRefresh) {
      return this.trafficRefresh
    }
    this.trafficRefresh = this.trafficResolver()
      .then((limits) => {
        this.trafficLimits = resolveSyncTrafficLimits({}, limits)
      })
      .catch(() => {
        /* Keep the last validated policy if settings temporarily cannot be read. */
      })
      .finally(() => {
        this.trafficRefresh = undefined
      })
    return this.trafficRefresh
  }

  constructor(
    private readonly accessService: SyncWebSocketAccessService = syncWebSocketAccessService,
    private readonly attachGateway: WebSocketGatewayAttach = attachWebSocketGateway,
    private readonly gatewayAccessService: WebSocketGatewayAccessService = webSocketGatewayAccessService,
    /**
     * The boot gate's recorder. Injectable for tests only; both composition
     * roots construct this runtime with no arguments, so the process-global
     * recorder the admin endpoint reads is the one that gets the reading.
     */
    private readonly diagnostics: SyncGateDiagnosticsRecorder = syncGateDiagnostics,
  ) {}

  attach({
    webDeploymentMarkerReader,
    ...options
  }: AttachOptions & {
    webDeploymentMarkerReader?: Pick<WebDeploymentMarkerReader, 'current' | 'startRefreshing'>
  }): AttachedGateway {
    if (this.gateway || this.stopPromise) {
      throw new Error('WebSocket gateway runtime is already active or stopping.')
    }

    if (options.sync && webDeploymentMarkerReader) {
      options.sync = { ...options.sync, getWebDeployment: () => webDeploymentMarkerReader.current() }
    }
    if (options.sync && this.trafficResolver) {
      const original = options.sync.onTrafficRefusal
      options = {
        ...options,
        sync: {
          ...options.sync,
          resolveClientIp: (request) => resolveWebSocketClientIp(request, options.app, process.env.CLIENT_IP_HEADER),
          trafficLimits: () => this.trafficLimits,
          onTrafficRefusal: (event) => {
            original?.(event)
            void this.trafficMetrics?.recordThrottle({
              bucket: `websocket-${event.plane}-${event.direction}`,
              ip: event.ip ?? '',
              method: 'WS',
              path: '/sockets/sync',
              transport: 'websocket',
              reason: event.reason,
              plane: event.plane,
              direction: event.direction,
            })
          },
        },
      }
    }
    const gateway = this.attachGateway(options)
    if (options.sync) {
      this.stopDeploymentRefresh = webDeploymentMarkerReader?.startRefreshing()
    }
    if (this.trafficResolver) {
      this.trafficTimer = setInterval(() => {
        void this.refreshTrafficPolicy()
      }, 5_000)
      this.trafficTimer.unref?.()
    }
    // The admin gate's SYNC_ITEMS verdict, read from the handshake's OWN
    // predicate (`sync.backend.ready()`, the whole of what syncCommandHandler
    // consults at AUTHENTICATED) on the very lane just handed to the gateway.
    //
    // Here, and not in a composition root, because:
    //   - both hosts attach through this line, so the bundled home server gets
    //     a MEASURED verdict with no HomeServer.ts edit. It used to record
    //     `syncingServerGrpcBound: true` ("in-process, satisfied by
    //     construction") and the pane read that self-assertion as the verdict,
    //     so the one state it could not report was the lane it never built: a
    //     home server that composes no `sync` option at all, or whose attach
    //     throws, published the same green as a working one. (The AUTH_JWT_SECRET
    //     term of `ready()` is NOT the example to use here, and this comment
    //     named it until t108: an empty value is a fatal startup at
    //     `Bootstrap/Container.ts`, so no host in that state is serving a pane
    //     to be wrong on. See the AUTH_JWT_SECRET note in SyncGateDiagnostics.);
    //   - a host that forgets the line cannot exist, so no future host can
    //     regress to a self-asserted claim;
    //   - it runs only AFTER the attach returned, so a lane whose gateway
    //     failed to attach reports no claim at all rather than ADVERTISED over
    //     a socket that never opened;
    //   - and it is here under test (SyncWebSocketRuntime.spec.ts), where the
    //     composition roots are not.
    //
    // Before the providers below are published, so the admin endpoint can
    // never observe a lane serving tickets while the gate still reads
    // "never probed". The call is total — `undefined` is recorded as "no lane"
    // and a throwing predicate as "unknown" — so it cannot interpose a failure
    // between a successful attach and this runtime owning the gateway.
    this.diagnostics.observeSyncItems(options.sync)
    this.gateway = gateway
    this.accessService.setProvider(gateway.sync)
    this.gatewayAccessService.setProvider(gateway)
    return gateway
  }

  isActive(): boolean {
    return this.gateway !== undefined || this.stopPromise !== undefined
  }

  async stop(): Promise<void> {
    this.stopDeploymentRefresh?.()
    this.stopDeploymentRefresh = undefined
    clearInterval(this.trafficTimer)
    this.trafficTimer = undefined
    if (this.stopPromise) {
      return this.stopPromise
    }
    const gateway = this.gateway
    if (!gateway) {
      return
    }

    this.gateway = undefined
    this.accessService.clearProvider(gateway.sync)
    this.gatewayAccessService.clearProvider(gateway)
    this.stopPromise = gateway.stop()
    try {
      await this.stopPromise
    } finally {
      this.stopPromise = undefined
    }
  }
}
