import { JsSandboxEditorIdentifier } from '@/Constants/StructuredNoteEditors'
import { WebApplication } from '@/Application/WebApplication'
import { staticAssetBase } from '@/Constants/StaticAssetBase'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import { isPayloadSourceRetrieved } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import {
  FunctionComponent,
  KeyboardEvent as ReactKeyboardEvent,
  SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { NoteViewController } from '../Controller/NoteViewController'
import { useEditorPersistenceDebounce } from '../useEditorPersistenceDebounce'
import Icon from '@/Components/Icon/Icon'
import {
  SandboxDocument,
  SandboxMode,
  SandboxPane,
  SANDBOX_CONSOLE_CHANNEL,
  SANDBOX_CONSOLE_MAX_ENTRIES,
  SANDBOX_CONSOLE_TRUNCATION_SUFFIX,
  SandboxConsoleEntryContent,
  SandboxDiagnosticCode,
  buildSandboxRunPayload,
  claimSandboxRunDelivery,
  createEmptySandboxDocument,
  createSandboxRunNonce,
  encodeSandboxPreview,
  isSandboxRunPayloadWithinLimit,
  parseSandboxDocument,
  normalizeSandboxConsoleEntry,
  serializeSandboxDocument,
} from './SandboxDocument'
import { initializeSandboxNoteText } from './initializeSandboxNoteText'

/** Identifier stored in `note.editorIdentifier` to mark a note as a JS Sandbox. */
export { JsSandboxEditorIdentifier } from '@/Constants/StructuredNoteEditors'
/** Identifier stored in `note.editorIdentifier` to mark a note as a Web App Sandbox. */
export { WebSandboxEditorIdentifier } from '@/Constants/StructuredNoteEditors'

export type { SandboxMode } from './SandboxDocument'

/** Resolve the editor mode from a note's editorIdentifier. */
export const sandboxModeForIdentifier = (identifier: string | undefined): SandboxMode => {
  return identifier === JsSandboxEditorIdentifier ? 'js' : 'web'
}

type ConsoleEntry = SandboxConsoleEntryContent & { id: number }

const diagnosticKeys = {
  'payload-too-large': 'sandboxRunPayloadLimit',
  'console-limit': 'sandboxConsoleLimit',
  'worker-failed': 'sandboxWorkerFailed',
  'execution-failed': 'sandboxExecutionFailed',
  'network-unavailable': 'sandboxNetworkUnavailable',
  'execution-timeout': 'sandboxExecutionTimedOut',
} as const satisfies Record<SandboxDiagnosticCode, string>

function displayConsoleMessage(t: TFunction<'notes'>, entry: ConsoleEntry): string {
  if (entry.code === 'execution-timeout' && entry.durationMs !== undefined) {
    return t('sandboxExecutionTimeoutDuration', { duration: entry.durationMs })
  }
  if (entry.code) {
    return t(diagnosticKeys[entry.code])
  }
  if (entry.truncated) {
    const text = entry.message.slice(0, -SANDBOX_CONSOLE_TRUNCATION_SUFFIX.length)
    return `${text}\n${t('sandboxConsoleTruncated')}`
  }
  return entry.message
}

type Props = {
  application: WebApplication
  controller: NoteViewController
  /** 'js' = JS-focused with console panel; 'web' = full rendered preview. */
  mode: SandboxMode
  readonly?: boolean
  customBackgroundColor?: string
  customTextColor?: string
}

/** Insert a literal tab on Tab keypress inside a textarea (keeps focus in the pane). */
const handleTabKey = (event: ReactKeyboardEvent<HTMLTextAreaElement>, onChange: (value: string) => void) => {
  if (event.key !== 'Tab' || event.shiftKey) {
    return
  }
  event.preventDefault()
  const target = event.currentTarget
  const start = target.selectionStart
  const end = target.selectionEnd
  const next = target.value.slice(0, start) + '  ' + target.value.slice(end)
  onChange(next)
  // Restore the caret just after the inserted spaces.
  requestAnimationFrame(() => {
    target.selectionStart = target.selectionEnd = start + 2
  })
}

export const SandboxEditor: FunctionComponent<Props> = ({
  controller,
  mode,
  readonly,
  customBackgroundColor,
  customTextColor,
}) => {
  const { t, i18n } = useTranslation(['notes', 'common'])
  const note = useRef(controller.item)
  const initialParse = useMemo(() => parseSandboxDocument(controller.item.text), [controller.item.text])
  const [document, setDocument] = useState<SandboxDocument>(initialParse.document)
  const [recoveryNotice, setRecoveryNotice] = useState(!initialParse.recovered)
  const [activePane, setActivePane] = useState<SandboxPane>(
    initialParse.document.activePane ?? (mode === 'js' ? 'js' : 'html'),
  )
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([])
  /**
   * An explicit Run snapshots the document and creates exactly one isolated
   * runner frame. Keeping this undefined initially is an availability and
   * consent boundary: merely opening or editing a note never executes code.
   */
  const [runSession, setRunSession] = useState<{ document: SandboxDocument; nonce: string; source: string }>()
  const [runError, setRunError] = useState(false)

  const ignoreNextChange = useRef(false)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const consoleEntryId = useRef(0)
  const consoleMessagesThisRun = useRef(0)
  const deliveredRunNonce = useRef<string | undefined>(undefined)

  const isReadonly = note.current.locked || Boolean(readonly)
  const captureConsole = mode === 'js'

  const persistDocument = useCallback(
    (doc: SandboxDocument) => {
      ignoreNextChange.current = true
      void controller.saveAndAwaitLocalPropagation({
        text: serializeSandboxDocument(doc),
        isUserModified: true,
        previews: {
          previewPlain: encodeSandboxPreview(doc, mode),
          previewHtml: undefined,
        },
      })
    },
    [controller, mode],
  )
  const persist = useEditorPersistenceDebounce({
    controller,
    noteUuid: controller.item.uuid,
    persist: persistDocument,
    disabled: isReadonly,
  })

  const updateDocument = useCallback(
    (updater: (doc: SandboxDocument) => SandboxDocument) => {
      setDocument((prev) => {
        const next = updater(prev)
        persist(next)
        return next
      })
    },
    [persist],
  )

  // Sync external (remote/retrieved) changes into the local sandbox.
  useEffect(() => {
    const disposer = controller.addNoteInnerValueChangeObserver((updatedNote, source) => {
      if (updatedNote.uuid !== note.current.uuid) {
        return
      }
      note.current = updatedNote
      if (ignoreNextChange.current) {
        ignoreNextChange.current = false
        return
      }
      if (isPayloadSourceRetrieved(source)) {
        const { document: parsed } = parseSandboxDocument(updatedNote.text)
        setDocument(parsed)
      }
    })
    return disposer
  }, [controller])

  const clearConsole = useCallback(() => {
    consoleMessagesThisRun.current = 0
    setConsoleEntries([])
  }, [])

  const stop = useCallback(() => {
    clearConsole()
    setRunError(false)
    setRunSession(undefined)
  }, [clearConsole])

  // Run the current document: snapshot it into the iframe and reset the console.
  const run = useCallback(() => {
    clearConsole()
    if (!isSandboxRunPayloadWithinLimit(document)) {
      setRunSession(undefined)
      setRunError(true)
      return
    }
    setRunError(false)
    const nonce = createSandboxRunNonce()
    const locale = getLocaleDescriptor(i18n.language).code
    const webRunner = window.location.protocol === 'https:' || window.location.protocol === 'http:'
    const localeQuery = webRunner && locale !== 'en-US' ? `?lang=${locale}` : ''
    setRunSession({ document, nonce, source: `${staticAssetBase}sandbox.html${localeQuery}#${nonce}` })
  }, [clearConsole, document, i18n])

  // Listen for console messages posted by the sandbox iframe. The source is
  // validated to be exactly our iframe's contentWindow so no other frame can
  // inject lines into the panel.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) {
        return
      }
      const data = event.data as (Parameters<typeof normalizeSandboxConsoleEntry>[0] & { channel?: unknown }) | null
      if (!data || data.channel !== SANDBOX_CONSOLE_CHANNEL || typeof data.message !== 'string') {
        return
      }
      if (data.code === 'payload-too-large' && data.level === 'error') {
        setRunError(true)
        return
      }
      if (!captureConsole) {
        return
      }
      const entry = normalizeSandboxConsoleEntry(data, consoleMessagesThisRun.current)
      if (!entry) {
        return
      }
      consoleMessagesThisRun.current += 1
      consoleEntryId.current += 1
      const nextEntry = { id: consoleEntryId.current, ...entry }
      setConsoleEntries((prev) => (prev.length < SANDBOX_CONSOLE_MAX_ENTRIES ? [...prev, nextEntry] : prev))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [captureConsole])

  const sendRunPayload = useCallback(
    (event: SyntheticEvent<HTMLIFrameElement>) => {
      const frameWindow = event.currentTarget.contentWindow
      if (!frameWindow || !runSession || !claimSandboxRunDelivery(deliveredRunNonce, runSession.nonce)) {
        return
      }
      if (!isSandboxRunPayloadWithinLimit(runSession.document)) {
        setRunSession(undefined)
        setRunError(true)
        return
      }
      frameWindow.postMessage(
        buildSandboxRunPayload(runSession.document, { captureConsole, nonce: runSession.nonce }),
        '*',
      )
    },
    [runSession, captureConsole],
  )

  const setPaneValue = useCallback(
    (pane: SandboxPane, value: string) => {
      updateDocument((doc) => ({ ...doc, [pane]: value, activePane: pane }))
    },
    [updateDocument],
  )

  // JS Sandbox leads with the JS pane; Web App Sandbox shows HTML/CSS/JS evenly.
  const panes: SandboxPane[] = mode === 'js' ? ['js', 'html', 'css'] : ['html', 'css', 'js']

  const paneLabel: Record<SandboxPane, string> = { html: 'HTML', css: 'CSS', js: 'JS' }

  const codeTextareaClass =
    'h-full w-full flex-grow resize-none border-0 bg-default p-3 font-mono text-sm leading-relaxed text-text outline-none'

  return (
    <div
      className="flex h-full w-full flex-grow flex-col overflow-hidden"
      style={{ backgroundColor: customBackgroundColor, color: customTextColor }}
    >
      {/* Toolbar */}
      <div className="border-border bg-contrast flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="code" className="text-info flex-shrink-0" />
          <span className="truncate text-sm font-bold">
            {t(mode === 'js' ? 'noteTypePickerJsSandbox' : 'noteTypePickerWebSandbox')}
          </span>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <span className="text-passive-1 hidden items-center gap-1 text-xs sm:flex" title={t('sandboxIsolationHelp')}>
            <Icon type="lock" size="small" />
            {t('sandboxIsolated')}
          </span>
          <button
            className="bg-info text-info-contrast flex items-center gap-1 rounded px-3 py-1 text-sm font-semibold hover:opacity-90"
            onClick={run}
            title={t('sandboxRunCode')}
          >
            <Icon type="arrow-right" size="small" />
            {t('sandboxRun')}
          </button>
          {runSession && (
            <button
              className="border-border text-text rounded border px-3 py-1 text-sm font-semibold hover:opacity-90"
              onClick={stop}
              title={t('sandboxStopReset')}
            >
              {t('sandboxStop')}
            </button>
          )}
        </div>
      </div>

      {runError && (
        <div className="border-danger bg-danger-faded text-danger border-b px-3 py-2 text-xs" role="alert">
          {t('sandboxRunPayloadLimit')}
        </div>
      )}

      {recoveryNotice && (
        <div className="border-warning bg-warning-faded text-accessory-tint-3 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <span>{t('sandboxRecovery')}</span>
          <button className="ms-auto underline" onClick={() => setRecoveryNotice(false)}>
            {t('common:close')}
          </button>
        </div>
      )}

      {/* Editor + preview. Stacks vertically on mobile, side-by-side on md+. */}
      <div className="flex min-h-0 flex-grow flex-col md:flex-row">
        {/* Code panes */}
        <div className="border-border flex min-h-0 flex-1 flex-col border-b md:border-e md:border-b-0">
          <div className="border-border bg-contrast flex items-center gap-1 border-b px-2 py-1">
            {panes.map((pane) => (
              <button
                key={pane}
                className={classNames(
                  'rounded px-3 py-1 text-xs font-semibold',
                  activePane === pane ? 'bg-info text-info-contrast' : 'text-passive-1 hover:bg-default',
                )}
                onClick={() => setActivePane(pane)}
              >
                {paneLabel[pane]}
              </button>
            ))}
          </div>
          <div className="flex min-h-[12rem] flex-grow md:min-h-0">
            {panes.map((pane) => (
              <textarea
                key={pane}
                className={classNames(codeTextareaClass, activePane === pane ? 'block' : 'hidden')}
                value={document[pane]}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                dir="ltr"
                disabled={isReadonly}
                placeholder={pane === 'js' ? '// JavaScript' : pane === 'css' ? '/* CSS */' : '<!-- HTML -->'}
                onChange={(event) => setPaneValue(pane, event.target.value)}
                onKeyDown={(event) => handleTabKey(event, (value) => setPaneValue(pane, value))}
                aria-label={t('sandboxCodePane', { language: pane === 'js' ? 'JavaScript' : paneLabel[pane] })}
              />
            ))}
          </div>
        </div>

        {/* Preview / output */}
        <div className="flex min-h-[12rem] flex-1 flex-col md:min-h-0">
          {mode === 'js' ? (
            <>
              <div className="border-border bg-contrast text-passive-1 flex items-center justify-between border-b px-3 py-1 text-xs font-semibold">
                <span>{t('sandboxConsole')}</span>
                {consoleEntries.length > 0 && (
                  <button className="text-info hover:underline" onClick={clearConsole}>
                    {t('common:clear')}
                  </button>
                )}
              </div>
              <div className="bg-default min-h-0 flex-grow overflow-auto p-2 font-mono text-xs">
                {consoleEntries.length === 0 ? (
                  <p className="text-passive-2">{t('sandboxConsoleEmpty')}</p>
                ) : (
                  consoleEntries.map((entry) => (
                    <div
                      key={entry.id}
                      dir="auto"
                      className={classNames(
                        'border-border border-b py-1 break-words whitespace-pre-wrap',
                        entry.level === 'error' ? 'text-danger' : entry.level === 'warn' ? 'text-warning' : 'text-text',
                      )}
                    >
                      {displayConsoleMessage(t, entry)}
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              <div className="border-border bg-contrast text-passive-1 border-b px-3 py-1 text-xs font-semibold">
                {t('sandboxPreview')}
              </div>
              <div className="min-h-0 flex-grow bg-white">
                {runSession ? (
                  <iframe
                    ref={iframeRef}
                    key={runSession.nonce}
                    title={t('sandboxPreviewFrame')}
                    className={classNames('h-full w-full border-0', runError && 'hidden')}
                    sandbox="allow-scripts"
                    src={runSession.source}
                    onLoad={sendRunPayload}
                  />
                ) : (
                  <div className="text-passive-2 bg-default flex h-full items-center justify-center p-4 text-center text-xs">
                    {t('sandboxPreviewEmpty')}
                  </div>
                )}
              </div>
            </>
          )}
          {/* JS Sandbox still needs a (hidden) iframe to actually run the code and
              post console messages back. Web mode renders the visible iframe above. */}
          {mode === 'js' && runSession && (
            <iframe
              ref={iframeRef}
              key={runSession.nonce}
              title={t('sandboxRunnerFrame')}
              className="h-0 w-0"
              sandbox="allow-scripts"
              src={runSession.source}
              onLoad={sendRunPayload}
              aria-hidden
            />
          )}
        </div>
      </div>
    </div>
  )
}

export const initializeJsSandboxNoteText = (): string => initializeSandboxNoteText('js')
export const initializeWebSandboxNoteText = (): string => initializeSandboxNoteText('web')
export const initializeEmptySandboxNoteText = (): string => serializeSandboxDocument(createEmptySandboxDocument())
