import { isAssistantActionNotAllowedError, MODE_TOOL_DENIAL } from './AssistantActionNotAllowedError'
import { AssistantCompletionError } from './AssistantCompletionError'
import { AssistantResearchError, describeResearchFailure, researchActionNotAllowed } from './AssistantResearchError'
import { getAssistantCopy } from './assistantCopy'
import type { AssistantImageAttachment } from './attachments'
import type { WebApplication } from '@/Application/WebApplication'
import { run, AgentOptions, AgentResult } from './agent'
import type { AssistantConversationMode } from './conversationModes'
import type { ChatMessage, ToolSession } from './types'
import { runResearchMode } from './researchMode'
import { DEEP_RESEARCH_REFINE_SYSTEM_PROMPT, runDeepResearch, type DeepResearchProgress } from './deepResearch'
import { gatherResearchWebEvidence, ResearchWebEvidence, researchWebSourcesMarkdown } from './researchWebEvidence'
import { runDeepWebResearch, DeepWebResult, type DeepWebStopReason } from './deepResearchWeb'
import { loadDeepResearchSettings, normalizeDeepResearchWebLimits } from './deepResearchSettings'
import { DEFAULT_SAMPLING_SETTINGS, getMaxRunTimeMs } from './samplingSettings'
import { wrapUntrustedNoteContext } from './prompts'
import i18n from '@/Internationalization/i18n'

const webStopReason = {
  'rate-limited': 'assistantResearchReportRateLimited',
  'sufficient-evidence': 'assistantResearchReportEnoughEvidence',
  'source-limit': 'assistantResearchReportSourceLimit',
  'time-limit': 'assistantResearchReportTimeLimit',
  exhausted: 'assistantResearchReportExhausted',
  unavailable: 'assistantResearchReportStatusUnavailable',
  aborted: 'assistantResearchStopped',
} as const satisfies Record<DeepWebStopReason, Parameters<typeof getAssistantCopy>[0]>

export interface ConversationModeExtras {
  application: WebApplication
  /** User-authored instruction only. Never a directive prompt containing a private excerpt. */
  prompt: string
  /** Already scoped and authorized context; this runner never reads the note library. */
  contextText: string
  images?: AssistantImageAttachment[]
  isCurrent: () => boolean
  onResearchProgress?: (progress: DeepResearchProgress) => void
  /** Must use the chat approval path, including remembered tool denials. Absence disables web. */
  isWebToolDenied?: (action: 'search' | 'fetch') => boolean
  requestWebConfirmation?: (action: 'search' | 'fetch', value: string) => Promise<boolean>
}

type AbortAwareSession = ToolSession & { setAbortSignal?: (signal: AbortSignal) => void }
class ModeOutputLimit extends Error {
  constructor(readonly partial: string) {
    super(getAssistantCopy('assistantResearchErrorOutputLimit'))
  }
}
class ModeBoundary extends Error {
  constructor(readonly stopReason: 'aborted' | 'time_limit' | 'max_steps') {
    super(
      stopReason === 'time_limit'
        ? getAssistantCopy('assistantResearchErrorTimeLimit')
        : stopReason === 'max_steps'
          ? getAssistantCopy('assistantResearchErrorCallLimit')
          : getAssistantCopy('assistantResearchErrorStopped'),
    )
  }
}

function restrictSession(session: ToolSession, mode: 'chat' | 'plan', isCurrent: () => boolean): AbortAwareSession {
  const available = () => session.tools().filter((tool) => !tool.mutating)
  return {
    tools: available,
    setAbortSignal: (signal) => (session as AbortAwareSession).setAbortSignal?.(signal),
    async call(name, args, callId) {
      if (!isCurrent() || !available().some((tool) => tool.name === name)) {
        return { cancelled: true, message: MODE_TOOL_DENIAL[mode] }
      }
      return session.call(name, args, callId)
    },
  }
}

/** Mode restrictions are execution guards, independent of model instructions or approval policy. */
export async function runConversationMode(
  mode: AssistantConversationMode,
  history: ChatMessage[],
  options: AgentOptions,
  extras: ConversationModeExtras,
): Promise<AgentResult> {
  if (mode === 'agent' || mode === 'chat' || mode === 'plan') {
    return run(history, {
      ...options,
      session: mode === 'agent' ? options.session : restrictSession(options.session, mode, extras.isCurrent),
      systemPrompt:
        mode === 'plan'
          ? `${options.systemPrompt}\n\nPlan the work and explain proposed changes. Do not make changes.`
          : mode === 'chat'
            ? `${options.systemPrompt}\n\nAnswer questions about the supplied context. Use available read-only tools when needed; do not make changes.`
            : options.systemPrompt,
    })
  }

  const controller = new AbortController()
  const deepLimits = normalizeDeepResearchWebLimits(loadDeepResearchSettings())
  const configuredTime = mode === 'deep-research' ? deepLimits.timeBudgetMinutes * 60_000 : options.maxRunTimeMs
  const budgetMs =
    typeof configuredTime === 'number' && Number.isFinite(configuredTime) && configuredTime > 0
      ? configuredTime
      : getMaxRunTimeMs(DEFAULT_SAMPLING_SETTINGS)
  const deadlineAt = Date.now() + budgetMs
  const maxCalls =
    mode === 'deep-research'
      ? 245
      : Number.isFinite(options.maxSteps) && (options.maxSteps ?? 0) > 0
        ? Math.max(1, Math.min(6, Math.floor(options.maxSteps!)))
        : 6
  let calls = 0
  let partialFinal = ''
  let deepWeb: DeepWebResult | undefined
  let deadlineReached = false
  const abortFromCaller = () => controller.abort(options.signal?.reason)
  if (options.signal?.aborted) {
    abortFromCaller()
  } else {
    options.signal?.addEventListener('abort', abortFromCaller, { once: true })
  }
  const timer = setTimeout(() => {
    deadlineReached = true
    controller.abort()
  }, budgetMs)
  ;(options.session as AbortAwareSession).setAbortSignal?.(controller.signal)
  const check = () => {
    if (Date.now() >= deadlineAt) {
      deadlineReached = true
      controller.abort()
    }
    if (deadlineReached) {
      throw new ModeBoundary('time_limit')
    }
    if (controller.signal.aborted || !extras.isCurrent()) {
      throw new ModeBoundary('aborted')
    }
  }
  const guarded = async <T>(work: () => Promise<T>): Promise<T> => {
    check()
    let removeAbort = () => {}
    const aborted = new Promise<never>((_, reject) => {
      const rejectAbort = () => reject(new ModeBoundary(deadlineReached ? 'time_limit' : 'aborted'))
      controller.signal.addEventListener('abort', rejectAbort, { once: true })
      removeAbort = () => controller.signal.removeEventListener('abort', rejectAbort)
    })
    try {
      const result = await Promise.race([Promise.resolve().then(work), aborted])
      check()
      return result
    } finally {
      removeAbort()
    }
  }

  const complete = async (
    system: string,
    user: string,
    finalPhase = system !== DEEP_RESEARCH_REFINE_SYSTEM_PROMPT,
  ): Promise<string> => {
    check()
    if (calls >= maxCalls) {
      throw new ModeBoundary('max_steps')
    }
    calls += 1
    // Private images and follow-up context belong to synthesis, never public-query planning.
    const steers = finalPhase ? (options.control?.drainSteers().filter((value) => value.trim()) ?? []) : []
    steers.forEach((value) => options.onSteer?.(value))
    const iterator = options.provider
      .send({
        system,
        messages: [
          { role: 'user', content: user, ...(finalPhase && extras.images?.length ? { images: extras.images } : {}) },
          ...steers.map((content) => ({ role: 'user' as const, content })),
        ],
        tools: [],
        signal: controller.signal,
      })
      [Symbol.asyncIterator]()
    let text = ''
    let finished = false
    let outputLimited = false
    let completed = false
    try {
      for (;;) {
        const next = await guarded(() => iterator.next())
        if (next.done) {
          completed = true
          break
        }
        const event = next.value
        if (event.kind === 'text-delta') {
          text += event.delta
          if (text.length > 240_000) {
            throw new AssistantResearchError('assistantResearchErrorTextLimit')
          }
          if (finalPhase) {
            partialFinal = text
          }
        } else if (event.kind === 'error') {
          throw new AssistantCompletionError(event)
        } else if (event.kind === 'tool-call') {
          throw new AssistantResearchError('assistantResearchErrorUnexpectedTool')
        } else if (event.kind === 'finish') {
          if (event.stopReason === 'error' || event.stopReason === 'tool_use') {
            throw new AssistantResearchError('assistantResearchErrorIncompleteResponse')
          }
          outputLimited = event.stopReason === 'max_tokens'
          finished = true
        }
      }
      if (!finished) {
        throw new AssistantResearchError('assistantResearchErrorEndedEarly')
      }
      check()
      if (outputLimited) {
        if (!finalPhase) {
          throw new AssistantResearchError('assistantResearchErrorIntermediateLimit')
        }
        throw new ModeOutputLimit(text)
      }
      return text
    } finally {
      if (!completed && iterator.return) {
        try {
          void Promise.resolve(iterator.return()).catch(() => undefined)
        } catch {
          /* Cleanup cannot override an authoritative cancellation or failure. */
        }
      }
    }
  }

  try {
    check()
    const hasWebTool = (action: 'search' | 'fetch') =>
      options.session.tools().some((tool) => tool.name === `web.${action}` && !tool.mutating)
    const gather = (
      query: string,
      batch: { maxSources?: number; excludeUrls?: ReadonlySet<string>; signal?: AbortSignal } = {},
    ) =>
      gatherResearchWebEvidence(extras.application, query, {
        ...batch,
        signal: batch.signal ?? controller.signal,
        onToolCall: options.onToolCall,
        onToolResult: options.onToolResult,
        isWebToolDenied: (action) => !hasWebTool(action) || !!extras.isWebToolDenied?.(action),
        isCurrent: () => extras.isCurrent() && !controller.signal.aborted,
        requestConfirmation: async (action, value) => {
          check()
          if (!hasWebTool(action)) {
            throw researchActionNotAllowed('assistantResearchErrorWebUnavailable')
          }
          const approved = await guarded(() => extras.requestWebConfirmation!(action, value))
          check()
          if (!approved) {
            throw researchActionNotAllowed(
              action === 'search' ? 'assistantResearchErrorSearchDenied' : 'assistantResearchErrorFetchDenied',
            )
          }
          if (!hasWebTool(action)) {
            throw researchActionNotAllowed('assistantResearchErrorWebUnavailable')
          }
          return true
        },
      })
    let webEvidence: ResearchWebEvidence = { sources: [], status: 'unavailable' }
    if (extras.requestWebConfirmation && hasWebTool('search')) {
      if (mode === 'deep-research') {
        deepWeb = await runDeepWebResearch(
          extras.prompt,
          {
            gather,
            complete: (system, user) => complete(system, user, false),
          },
          { limits: deepLimits, signal: controller.signal, onProgress: extras.onResearchProgress },
        )
        webEvidence = deepWeb.evidence
        // Preserve useful evidence if the wall-clock deadline ended the run.
        // Planner JSON is never treated as a partial user-facing report.
        if (deepWeb.stopReason === 'time-limit' || deepWeb.stopReason === 'aborted') {
          const finalText = [
            `## ${getAssistantCopy('assistantResearchReportPartial')}`,
            deepWeb.summary || getAssistantCopy('assistantResearchReportNoDigest'),
            `> ${getAssistantCopy('assistantResearchReportNoSynthesis')}`,
            researchWebSourcesMarkdown(webEvidence),
          ].join('\n\n')
          if (extras.isCurrent()) {
            options.onTextDelta?.(finalText)
          }
          return {
            finalText,
            steps: calls,
            stopReason: deadlineReached ? 'time_limit' : deepWeb.stopReason === 'aborted' ? 'aborted' : 'time_limit',
          }
        }
      } else {
        extras.onResearchProgress?.({ kind: 'searching-web' })
        webEvidence = await guarded(() => gather(extras.prompt))
      }
    }
    const context = extras.contextText.slice(0, 24_000)
    let finalText: string
    if (mode === 'research') {
      const result = await runResearchMode(
        extras.prompt,
        (system, user) =>
          complete(
            system,
            `${user}${context ? `\n\nExplicitly selected private context (not a web search query):\n${wrapUntrustedNoteContext(context)}` : ''}`,
          ),
        { signal: controller.signal, webEvidence },
      )
      check()
      finalText = result?.body ?? getAssistantCopy('assistantResearchReportMissingTopic')
    } else {
      const corpus = []
      for (let offset = 0; offset < context.length; offset += 4_000) {
        corpus.push({
          uuid: `scoped-context-${offset / 4_000 + 1}`,
          title: getAssistantCopy('assistantResearchReportContextExcerpt', { index: offset / 4_000 + 1 }),
          text: context.slice(offset, offset + 4_000),
        })
      }
      const result = await runDeepResearch(extras.prompt, corpus, complete, {
        signal: controller.signal,
        webEvidence,
        webSummary: deepWeb?.summary,
        onProgress: extras.onResearchProgress,
        limits: {
          maxRounds: Math.max(1, Math.min(4, maxCalls - 1)),
          maxNotes: 6,
          initialNotes: maxCalls === 1 ? 6 : 2,
          snippetChars: 4_000,
        },
        retrieve: (docs, _query, limit) =>
          docs.slice(0, limit).map((doc) => ({ noteUuid: doc.uuid, noteTitle: doc.title })),
      })
      check()
      finalText =
        result.stopReason === 'no-candidates' ? getAssistantCopy('assistantResearchReportNoContent') : result.report
      if (result.sources.length) {
        finalText += `\n\n## ${getAssistantCopy('assistantResearchReportSelectedSources')}\n\n${result.sources.map((source, index) => `- [${index + 1}] ${source.title || getAssistantCopy('assistantUntitledNote')}`).join('\n')}`
      }
    }
    if (deepWeb) {
      const formatNumber = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en-US')
      finalText += [
        `\n\n### ${getAssistantCopy('assistantResearchReportBreakdown')}\n`,
        `- ${getAssistantCopy('assistantResearchReportWebPages', {
          covered: formatNumber.format(deepWeb.evidence.sources.length),
          limit: formatNumber.format(deepLimits.maxSources),
        })}`,
        `- ${getAssistantCopy('assistantResearchReportRounds', { rounds: formatNumber.format(deepWeb.rounds) })}`,
        `- ${getAssistantCopy('assistantResearchReportElapsed', {
          minutes: formatNumber.format(Math.ceil(deepWeb.elapsedMs / 60_000)),
        })}`,
        `- ${getAssistantCopy('assistantResearchReportStopReason', {
          reason: getAssistantCopy(webStopReason[deepWeb.stopReason]),
        })}\n`,
      ].join('\n')
    }
    options.onTextDelta?.(finalText)
    options.onAssistantMessage?.(finalText)
    return { finalText, steps: calls, stopReason: 'end_turn' }
  } catch (error) {
    if (error instanceof ModeOutputLimit && extras.isCurrent() && !controller.signal.aborted) {
      const finalText = `${error.partial}\n\n> ${error.message}`
      options.onTextDelta?.(finalText)
      options.onAssistantMessage?.(finalText)
      return { finalText, steps: calls, stopReason: 'max_tokens' }
    }
    const failure =
      !(error instanceof ModeBoundary) && (controller.signal.aborted || !extras.isCurrent())
        ? new ModeBoundary(deadlineReached ? 'time_limit' : 'aborted')
        : error
    if (failure instanceof ModeBoundary) {
      const finalText = partialFinal
        ? `${partialFinal}\n\n> ${failure.message} ${getAssistantCopy('assistantResearchErrorPartial')}`
        : deepWeb?.summary
          ? [
              `## ${getAssistantCopy('assistantResearchReportPartial')}`,
              deepWeb.summary,
              `> ${failure.message} ${getAssistantCopy('assistantResearchReportNoSynthesis')}`,
              researchWebSourcesMarkdown(deepWeb.evidence),
            ].join('\n\n')
          : failure.message
      if (extras.isCurrent()) {
        options.onTextDelta?.(finalText)
      }
      return { finalText, steps: calls, stopReason: failure.stopReason }
    }
    if (isAssistantActionNotAllowedError(failure)) {
      return {
        finalText: describeResearchFailure(failure).slice(0, 2000),
        describeError: () => describeResearchFailure(failure).slice(0, 2000),
        steps: calls,
        stopReason: 'error',
        errorCode: 'ACTION_NOT_ALLOWED',
      }
    }
    if (partialFinal && extras.isCurrent()) {
      options.onTextDelta?.(partialFinal)
    }
    return {
      finalText: describeResearchFailure(failure),
      describeError: () => describeResearchFailure(failure),
      steps: calls,
      stopReason: 'error',
    }
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', abortFromCaller)
  }
}
