import { AssistantAttachmentError, assertImageRequestBudget, normalizeAssistantAttachments } from './attachments'
import { getAssistantCopy } from './assistantCopy'
import { assistantUsageService, type AssistantUsageService } from './AssistantUsageService'
import { assistantHttpError, assistantNetworkError, assistantStreamError } from './AssistantHttpError'
import { Provider, ProviderEvent, ProviderRequest } from './types'
import type { AssistantChatRunProof } from './assistantChatRunLease'

const MALFORMED_PROXY_FRAME = Symbol('malformed-proxy-frame')

function normalizeSseBuffer(buffer: string, streamEnded = false): string {
  const hasIncompleteCrLf = !streamEnded && buffer.endsWith('\r')
  const complete = hasIncompleteCrLf ? buffer.slice(0, -1) : buffer
  return complete.replace(/\r\n/g, '\n').replace(/\r/g, '\n') + (hasIncompleteCrLf ? '\r' : '')
}

export interface ProxyProviderOptions {
  usageService?: AssistantUsageService
  chatRunLease?: AssistantChatRunProof
  /** Provider id understood by the server proxy (anthropic | openai | ollama). */
  provider: string
  model: string
  /**
   * Performs the authenticated POST to /v1/assistant/stream and resolves with
   * the raw streaming Response. Supplied by the React component which owns the
   * application's host + session token.
   */
  postStream: (body: unknown, signal?: AbortSignal) => Promise<Response>
  signal?: AbortSignal
}

/**
 * A Provider whose send() POSTs one model turn to the server-side LLM proxy and
 * parses the Server-Sent Events stream back into ProviderEvents. No provider API
 * key ever touches the browser.
 */
export class ProxyProvider implements Provider {
  readonly id: string

  constructor(private readonly options: ProxyProviderOptions) {
    this.id = options.provider
  }

  async *send(req: ProviderRequest): AsyncIterable<ProviderEvent> {
    const usageService = this.options.usageService ?? assistantUsageService
    const body = {
      ...(this.options.provider ? { provider: this.options.provider } : {}),
      ...(this.options.model ? { model: this.options.model } : {}),
      ...(this.options.chatRunLease ? { chatRunLease: this.options.chatRunLease } : {}),
      system: req.system,
      messages: req.messages,
      tools: req.tools,
      ...(req.purpose === 'safety-review' ? { purpose: req.purpose } : {}),
      // Provider, model, and generation settings are intentionally absent. The
      // authenticated backend profile is authoritative in proxy mode; stale
      // device-local Direct-mode settings must never influence its cost/safety
      // boundary. A safety-review purpose can only make the server's own output
      // cap narrower; the client never supplies the cap itself.
    }

    if (req.messages.some((message) => message.images?.length)) {
      try {
        for (const message of req.messages) {
          if (
            message.images !== undefined &&
            (message.role !== 'user' ||
              !normalizeAssistantAttachments(message.images)?.every((item) => item.kind === 'image'))
          ) {
            throw new AssistantAttachmentError('assistantAttachmentErrorInvalidImage')
          }
        }
        assertImageRequestBudget(body)
      } catch (error) {
        yield {
          kind: 'error',
          message: getAssistantCopy(
            error instanceof AssistantAttachmentError ? error.key : 'assistantAttachmentErrorInvalidImage',
          ),
        }
        yield { kind: 'finish', stopReason: 'error' }
        return
      }
    }
    const signal = req.signal ?? this.options.signal
    let response: Response
    try {
      response = await this.options.postStream(body, signal)
    } catch (error) {
      yield { kind: 'error', message: assistantNetworkError(error, 'proxy', signal) }
      yield { kind: 'finish', stopReason: 'error' }
      return
    }

    if (!response.ok || !response.body) {
      yield { kind: 'error', message: await assistantHttpError(response, 'proxy') }
      yield { kind: 'finish', stopReason: 'error' }
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let usage: Extract<ProviderEvent, { kind: 'usage' }> | undefined
    let finished = false
    let failed = false

    const observe = (event: ProviderEvent): void => {
      if (event.kind === 'usage') {
        usage = event
      } else if (event.kind === 'error') {
        failed = true
      } else if (event.kind === 'finish') {
        finished = true
        failed = failed || event.stopReason === 'error'
      }
    }

    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) {
          buffer += decoder.decode()
          buffer = normalizeSseBuffer(buffer, true)
          break
        }
        buffer += decoder.decode(value, { stream: true })
        buffer = normalizeSseBuffer(buffer)

        // SSE frames are separated by a blank line.
        let separatorIndex = buffer.indexOf('\n\n')
        while (separatorIndex !== -1) {
          const frame = buffer.slice(0, separatorIndex)
          buffer = buffer.slice(separatorIndex + 2)

          const event = this.parseFrame(frame)
          if (event === MALFORMED_PROXY_FRAME) {
            failed = true
            try {
              await reader.cancel()
            } catch {
              // The malformed stream is already terminal; cancellation is best effort.
            }
            yield { kind: 'error', message: 'The assistant proxy returned malformed stream data.' }
            yield { kind: 'finish', stopReason: 'error' }
            return
          }
          if (event) {
            observe(event)
            yield event
          }

          separatorIndex = buffer.indexOf('\n\n')
        }
      }
    } catch (error) {
      if (!finished) {
        yield { kind: 'error', message: assistantStreamError(error, 'proxy', signal) }
        yield { kind: 'finish', stopReason: 'error' }
        return
      }
      // Keep draining through EOF for trailing usage and server quota settlement.
      // A later transport failure cannot contradict an authoritative finish.
    }

    const trailing = this.parseFrame(buffer)
    if (trailing === MALFORMED_PROXY_FRAME && !finished) {
      yield { kind: 'error', message: 'The assistant proxy returned malformed stream data.' }
      yield { kind: 'finish', stopReason: 'error' }
      return
    }
    if (trailing && trailing !== MALFORMED_PROXY_FRAME) {
      observe(trailing)
      yield trailing
    }

    if (!finished) {
      if (!failed) {
        failed = true
        yield {
          kind: 'error',
          message: 'The assistant proxy ended before reporting a completion reason.',
        }
      }
      yield { kind: 'finish', stopReason: 'error' }
    }

    // Commit local counters only after a non-error terminal event. The server's
    // quota has the same success boundary, so failed/truncated requests remain
    // absent from both displays even if an upstream sent an early usage frame.
    if (!failed && finished) {
      usageService.record(
        usage
          ? {
              promptTokens: usage.promptTokens,
              completionTokens: usage.completionTokens,
              totalTokens: usage.totalTokens,
            }
          : {},
      )
    }
  }

  private parseFrame(frame: string): ProviderEvent | typeof MALFORMED_PROXY_FRAME | undefined {
    const dataLines: string[] = []
    for (const rawLine of frame.split('\n')) {
      const line = rawLine.trimEnd()
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(line.startsWith('data: ') ? 6 : 5))
      }
    }

    if (dataLines.length === 0) {
      return undefined
    }

    try {
      return JSON.parse(dataLines.join('\n')) as ProviderEvent
    } catch {
      return MALFORMED_PROXY_FRAME
    }
  }
}
