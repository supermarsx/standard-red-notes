import { ElementIds } from '@/Constants/ElementIDs'
import { SuperEditorContentId } from '@/Components/SuperEditor/Constants'

type Milestone = 'firstVisibleNote' | 'firstEditableNote' | 'localLoadComplete' | 'syncReady'
type Timings = Partial<Record<Milestone, number>>

/** One local trace per application. No item references or user data in the report. */
export class StartupTimings {
  private values: Timings = {}
  private stopped = false
  private observer?: ReturnType<StartupTimings['observeVisible']>
  private editorCleanups = new Set<() => void>()

  constructor(private readonly start: number) {}

  snapshot(): Timings {
    return { ...this.values }
  }

  private mark(name: Milestone) {
    if (this.stopped || this.values[name] !== undefined) {
      return
    }
    const now = performance.now()
    this.values[name] = Math.max(0, Math.round(now - this.start))
    try {
      performance.measure?.('red-notes:startup:' + name, { start: this.start, end: now })
    } catch {
      // User Timing Level 3 may be unavailable in the embedded browser.
    }
  }

  localLoaded() {
    this.mark('localLoadComplete')
  }

  initialSyncCompleted(onlineDownloadCompleted: boolean) {
    if (onlineDownloadCompleted) {
      this.mark('syncReady')
    }
  }

  // Intersection alone also fires in background tabs. Request fresh intersections on return.
  private observeVisible(callback: (target: Element) => void) {
    const targets = new Set<Element>()
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting, intersectionRect } of entries) {
        if (
          targets.has(target) &&
          target.isConnected &&
          !document.hidden &&
          isIntersecting &&
          intersectionRect.width > 0 &&
          intersectionRect.height > 0 &&
          target.checkVisibility?.({ checkVisibilityCSS: true, checkOpacity: true }) !== false
        ) {
          callback(target)
        }
      }
    })
    const refresh = () => {
      if (!document.hidden) {
        observer.disconnect()
        targets.forEach((element) => observer.observe(element))
      }
    }
    document.addEventListener('visibilitychange', refresh)
    return {
      observe(element: Element) {
        targets.add(element)
        observer.observe(element)
      },
      unobserve(element: Element) {
        targets.delete(element)
        observer.unobserve(element)
      },
      disconnect() {
        targets.clear()
        observer.disconnect()
        document.removeEventListener('visibilitychange', refresh)
      },
    }
  }

  private visible() {
    this.mark('firstVisibleNote')
    this.observer?.disconnect()
    this.observer = undefined
  }

  // A single observer covers all virtualized rows, including overscan.
  observeRow = (element: HTMLElement | null) => {
    if (
      !element ||
      this.stopped ||
      this.values.firstVisibleNote !== undefined ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return
    }
    this.observer ??= this.observeVisible(() => this.visible())
    const observer = this.observer
    // Untitled notes can have a zero-height title even when the row is visible.
    const row = element.closest('.content-list-item') ?? element
    observer.observe(row)
    return () => observer.unobserve(row)
  }

  observeEditor(container: HTMLElement, mode: string, writable: boolean) {
    if (this.stopped || this.values.firstEditableNote !== undefined || typeof IntersectionObserver === 'undefined') {
      return
    }
    // Suspense and collaboration can mount or unlock the editing surface after NoteView.
    const selector =
      mode === 'super'
        ? '#' + SuperEditorContentId
        : mode === 'plain'
          ? 'textarea#' + ElementIds.NoteTextEditor + ', .markdown-preview'
          : mode === 'component'
            ? 'iframe'
            : undefined
    let current: Element | undefined
    const editable = (element: Element) =>
      writable &&
      mode !== 'component' &&
      (mode === 'super'
        ? element.getAttribute('contenteditable') === 'true'
        : mode !== 'plain' || element.matches('textarea:enabled:not([readonly])'))
    const observer = this.observeVisible((element) => {
      this.visible()
      if (editable(element)) {
        this.mark('firstEditableNote')
        this.disconnectEditors()
      } else if (!writable || mode === 'component') {
        cleanup()
      }
    })
    const update = () => {
      const element = selector ? container.querySelector(selector) : container.firstElementChild
      if (current) {
        observer.unobserve(current)
      }
      current = element ?? undefined
      if (current) {
        observer.observe(current)
      }
    }
    const mutations = new MutationObserver((changes) => {
      if (
        !current ||
        !container.contains(current) ||
        changes.some((change) => change.target === current && change.type === 'attributes')
      ) {
        update()
      }
    })
    const cleanup = () => {
      mutations.disconnect()
      observer.disconnect()
      this.editorCleanups.delete(cleanup)
    }
    this.editorCleanups.add(cleanup)
    update()
    mutations.observe(container, {
      subtree: true,
      childList: true,
      attributeFilter: ['contenteditable', 'readonly', 'disabled'],
    })
    return cleanup
  }

  private disconnectEditors() {
    this.editorCleanups.forEach((cleanup) => cleanup())
  }

  stop() {
    this.stopped = true
    this.values = {}
    this.observer?.disconnect()
    this.observer = undefined
    this.disconnectEditors()
  }
}
