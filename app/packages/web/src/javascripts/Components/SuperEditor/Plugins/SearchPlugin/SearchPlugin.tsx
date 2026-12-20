import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { useLexicalEditable } from '@lexical/react/useLexicalEditable'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApplication } from '../../../ApplicationProvider'
import {
  SUPER_TOGGLE_SEARCH,
  SUPER_SEARCH_TOGGLE_REPLACE_MODE,
  SUPER_SEARCH_TOGGLE_CASE_SENSITIVE,
  SUPER_SEARCH_NEXT_RESULT,
  SUPER_SEARCH_PREVIOUS_RESULT,
  KeyboardKey,
} from '@standardrednotes/ui-services'
import { TranslateFromTopAnimation, TranslateToTopAnimation } from '../../../../Constants/AnimationConfigs'
import { useLifecycleAnimation } from '../../../../Hooks/useLifecycleAnimation'
import { classNames, debounce } from '@standardrednotes/utils'
import DecoratedInput from '../../../Input/DecoratedInput'
import { searchInElement } from './searchInElement'
import { useKeyboardService } from '../../../KeyboardServiceProvider'
import { ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, CloseIcon } from '@standardrednotes/icons'
import Button from '../../../Button/Button'
import { canUseCSSHiglights, SearchHighlightRenderer, SearchHighlightRendererMethods } from './SearchHighlightRenderer'
import { useStateRef } from '../../../../Hooks/useStateRef'
import { createPortal } from 'react-dom'
import {
  $createRangeSelection,
  $getSelection,
  $nodesOfType,
  $setSelection,
  COMMAND_PRIORITY_LOW,
  TextNode,
} from 'lexical'
import {
  OPEN_SUPER_SEARCH_COMMAND,
  OPEN_SUPER_SEARCH_REPLACE_COMMAND,
  SUPER_SEARCH_GO_TO_NEXT_COMMAND,
} from './searchCommands'
import { compileSearch, computeReplacement, SearchOptions } from './replaceLogic'
import { searchRegexInElement } from './searchRegexInElement'
import { getMatchCounter, nextResultIndex, previousResultIndex } from './matchCounter'
import StyledTooltip from '../../../StyledTooltip/StyledTooltip'
import Icon from '../../../Icon/Icon'
import { useShortcutLabel } from '../../../KeyboardShortcutIndicator/shortcutKeyLabel'

export function SearchPlugin() {
  const { t, i18n } = useTranslation(['editor', 'common', 'files', 'notes', 'settings'])
  const locale = i18n.resolvedLanguage
  const formatNumber = useMemo(() => new Intl.NumberFormat(locale).format, [locale])
  const application = useApplication()
  const [editor] = useLexicalComposerContext()
  const isEditable = useLexicalEditable()

  const [isSearchActive, setIsSearchActive] = useState(false)
  const [fullscreenElement, setFullscreenElement] = useState<Element | null>(null)
  useEffect(() => {
    const ownerDocument = editor.getRootElement()?.ownerDocument ?? document
    const update = () => setFullscreenElement(ownerDocument.fullscreenElement)
    update()
    ownerDocument.addEventListener('fullscreenchange', update)
    return () => ownerDocument.removeEventListener('fullscreenchange', update)
  }, [editor])

  const [query, setQuery] = useState('')
  const queryRef = useStateRef(query)
  const [results, setResults] = useState<Range[]>([])

  const [isCaseSensitive, setIsCaseSensitive] = useState(false)
  const isCaseSensitiveRef = useStateRef(isCaseSensitive)
  const toggleCaseSensitivity = useCallback(() => setIsCaseSensitive((sensitive) => !sensitive), [])

  const [isWholeWord, setIsWholeWord] = useState(false)
  const isWholeWordRef = useStateRef(isWholeWord)
  const toggleWholeWord = useCallback(() => setIsWholeWord((enabled) => !enabled), [])

  const [isRegex, setIsRegex] = useState(false)
  const isRegexRef = useStateRef(isRegex)
  const toggleRegex = useCallback(() => setIsRegex((enabled) => !enabled), [])

  const [regexError, setRegexError] = useState<string | null>(null)

  const [isReplaceMode, setIsReplaceMode] = useState(false)
  const showReplaceMode = isEditable && isReplaceMode
  const revealReplaceMode = useCallback(() => {
    if (!editor.isEditable()) {
      return
    }
    setIsSearchActive(true)
    setIsReplaceMode(true)
  }, [editor])
  const toggleReplaceMode = useCallback(() => {
    if (!editor.isEditable()) {
      return
    }
    setIsSearchActive(true)
    setIsReplaceMode((enabled) => !enabled)
  }, [editor])
  const [replaceQuery, setReplaceQuery] = useState('')

  const highlightRendererRef = useRef<SearchHighlightRendererMethods>(null)

  const [currentResultIndex, setCurrentResultIndex] = useState(-1)
  const highlightAndScrollResultIntoView = useCallback(
    (index: number) => {
      const result = results[index]
      if (!result) {
        return
      }
      const highlightRenderer = highlightRendererRef.current
      // Re-paint all matches while excluding the new active one so the distinct active
      // highlight isn't washed out by the all-matches highlight stacking on it. This also
      // restores the highlight on the previously-active match.
      highlightRenderer?.highlightMultipleRanges(results, result)
      highlightRenderer?.setActiveHighlight(result)
      result.startContainer.parentElement?.scrollIntoView({
        block: 'center',
      })
    },
    [results],
  )
  const goToNextResult = useCallback(() => {
    const next = nextResultIndex(currentResultIndex, results.length)
    if (next < 0) {
      return
    }
    highlightAndScrollResultIntoView(next)
    setCurrentResultIndex(next)
  }, [currentResultIndex, highlightAndScrollResultIntoView, results.length])
  const goToPrevResult = useCallback(() => {
    const prev = previousResultIndex(currentResultIndex, results.length)
    if (prev < 0) {
      return
    }
    highlightAndScrollResultIntoView(prev)
    setCurrentResultIndex(prev)
  }, [currentResultIndex, highlightAndScrollResultIntoView, results.length])

  const selectCurrentResult = useCallback(() => {
    if (results.length === 0) {
      return
    }
    const result = results[currentResultIndex]
    if (!result) {
      return
    }
    editor.update(() => {
      const rangeSelection = $createRangeSelection()
      rangeSelection.applyDOMRange(result)
      $setSelection(rangeSelection)
    })
  }, [currentResultIndex, editor, results])

  const [shouldHighlightAll, setShouldHighlightAll] = useState(canUseCSSHiglights)

  // Standard Red Notes: the panel is a centered, draggable floating dialog that
  // can collapse to a movable bubble. `panelPos` null == CSS-centered (the
  // "pops up neatly centered" initial state); once dragged it becomes an
  // absolute {x,y}. `dragRef` tracks an in-flight pointer drag (and whether it
  // actually moved, to tell a bubble click from a bubble drag).
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null)
  const [isMinimized, setIsMinimized] = useState(false)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null)

  const closeDialog = useCallback(() => {
    selectCurrentResult()
    setIsSearchActive(false)
    setQuery('')
    setResults([])
    setIsCaseSensitive(false)
    setIsWholeWord(false)
    setIsRegex(false)
    setRegexError(null)
    setIsReplaceMode(false)
    setReplaceQuery('')
    setShouldHighlightAll(canUseCSSHiglights)
    // Reopen centered + expanded next time.
    setPanelPos(null)
    setIsMinimized(false)
    editor.update(() => {
      if ($getSelection() !== null) {
        editor.focus()
      }
    })
  }, [editor, selectCurrentResult])

  // Non-toggling toolbar entry points (the "Selection" group). These OPEN the
  // panel rather than flipping it, so a second click keeps it open.
  useEffect(() => {
    const unregister = [
      editor.registerCommand(
        OPEN_SUPER_SEARCH_COMMAND,
        () => {
          setIsSearchActive(true)
          return true
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        OPEN_SUPER_SEARCH_REPLACE_COMMAND,
        () => {
          revealReplaceMode()
          return true
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        SUPER_SEARCH_GO_TO_NEXT_COMMAND,
        () => {
          goToNextResult()
          return true
        },
        COMMAND_PRIORITY_LOW,
      ),
    ]
    return () => unregister.forEach((cleanup) => cleanup())
  }, [editor, revealReplaceMode, goToNextResult])

  useEffect(() => {
    return application.keyboardService.addCommandHandlers([
      {
        command: SUPER_TOGGLE_SEARCH,
        category: 'Super notes',
        description: 'Search in current note',
        onKeyDown: (event) => {
          event.preventDefault()
          event.stopPropagation()
          setIsSearchActive((active) => !active)
        },
      },
      {
        command: SUPER_SEARCH_TOGGLE_REPLACE_MODE,
        category: 'Super notes',
        description: 'Search and replace in current note',
        onKeyDown: (event) => {
          if (!editor.isEditable()) {
            return
          }
          event.preventDefault()
          event.stopPropagation()
          revealReplaceMode()
        },
      },
      {
        command: SUPER_SEARCH_TOGGLE_CASE_SENSITIVE,
        onKeyDown() {
          toggleCaseSensitivity()
        },
      },
      {
        command: SUPER_SEARCH_NEXT_RESULT,
        category: 'Super notes',
        description: 'Go to next search result',
        onKeyDown(event) {
          event.preventDefault()
          event.stopPropagation()
          goToNextResult()
        },
      },
      {
        command: SUPER_SEARCH_PREVIOUS_RESULT,
        category: 'Super notes',
        description: 'Go to previous search result',
        onKeyDown(event) {
          event.preventDefault()
          event.stopPropagation()
          goToPrevResult()
        },
      },
    ])
  }, [application.keyboardService, editor, goToNextResult, goToPrevResult, toggleCaseSensitivity, revealReplaceMode])

  const searchQueryAndHighlight = useCallback(
    (query: string, options: SearchOptions) => {
      const highlightRenderer = highlightRendererRef.current
      const rootElement = editor.getRootElement()
      highlightRenderer?.clearHighlights()

      if (!rootElement || !query) {
        setResults([])
        setCurrentResultIndex(-1)
        setRegexError(null)
        return
      }

      let ranges: Range[] = []
      if (options.isRegex || options.isWholeWord) {
        const compiled = compileSearch(query, options, true)
        if (compiled.error) {
          setRegexError(compiled.error)
          setResults([])
          setCurrentResultIndex(-1)
          return
        }
        setRegexError(null)
        if (compiled.regex) {
          ranges = searchRegexInElement(rootElement, compiled.regex)
        }
      } else {
        setRegexError(null)
        // Literal, non-whole-word search keeps the cross-node-capable implementation.
        ranges = searchInElement(rootElement, query, options.isCaseSensitive)
      }

      setResults(ranges)
      if (ranges.length > 0) {
        setCurrentResultIndex(0)
        highlightRenderer?.highlightMultipleRanges(ranges, ranges[0])
        highlightRenderer?.setActiveHighlight(ranges[0])
      } else {
        highlightRenderer?.highlightMultipleRanges(ranges)
        setCurrentResultIndex(-1)
      }
    },
    [editor],
  )

  const handleQueryChange = useMemo(() => debounce(searchQueryAndHighlight, 30), [searchQueryAndHighlight])
  const handleEditorChange = useMemo(() => debounce(searchQueryAndHighlight, 250), [searchQueryAndHighlight])

  useEffect(() => {
    void handleQueryChange(query, { isCaseSensitive, isWholeWord, isRegex })
  }, [handleQueryChange, isCaseSensitive, isRegex, isWholeWord, query])

  useEffect(() => {
    return editor.registerUpdateListener(({ dirtyElements, dirtyLeaves, prevEditorState, tags }) => {
      if (
        (dirtyElements.size === 0 && dirtyLeaves.size === 0) ||
        tags.has('history-merge') ||
        prevEditorState.isEmpty()
      ) {
        return
      }

      void handleEditorChange(queryRef.current, {
        isCaseSensitive: isCaseSensitiveRef.current,
        isWholeWord: isWholeWordRef.current,
        isRegex: isRegexRef.current,
      })
    })
  }, [editor, handleEditorChange, isCaseSensitiveRef, isRegexRef, isWholeWordRef, queryRef])

  const currentOptions = useCallback(
    (): SearchOptions => ({ isCaseSensitive, isWholeWord, isRegex }),
    [isCaseSensitive, isRegex, isWholeWord],
  )

  /**
   * Performs the replacement over the editor's text nodes inside a single editor.update()
   * (one undoable step). When `replaceAll` is false only the first matching text node is
   * mutated (its first match), otherwise all matches in all text nodes are replaced.
   *
   * Note: matches are computed per individual TextNode, so a match that spans multiple
   * text nodes (across formatting boundaries) is not replaced. This mirrors the regex
   * highlight limitation and is a documented best-effort behavior.
   */
  const runReplace = useCallback(
    (replaceAll: boolean) => {
      if (!editor.isEditable()) {
        return
      }
      const options = currentOptions()
      const compiled = compileSearch(query, options, replaceAll)
      if (compiled.error) {
        setRegexError(compiled.error)
        return
      }
      if (!compiled.regex || !query) {
        return
      }

      let didReplace = false
      editor.update(
        () => {
          const textNodes = $nodesOfType(TextNode)
          for (const node of textNodes) {
            const text = node.getTextContent()
            const { output, count } = computeReplacement(text, query, replaceQuery, options, replaceAll)
            if (count > 0 && output !== text) {
              node.setTextContent(output)
              didReplace = true
              if (!replaceAll) {
                break
              }
            }
          }
        },
        {
          tag: 'skip-dom-selection',
        },
      )

      if (didReplace) {
        searchQueryAndHighlight(query, options)
      }
    },
    [currentOptions, editor, query, replaceQuery, searchQueryAndHighlight],
  )

  const replaceCurrentResult = useCallback(() => runReplace(false), [runReplace])
  const replaceAllResults = useCallback(() => runReplace(true), [runReplace])

  const [isMounted, setElement] = useLifecycleAnimation({
    open: isSearchActive,
    enter: TranslateFromTopAnimation,
    exit: TranslateToTopAnimation,
  })

  const focusOnMount = useCallback((node: HTMLInputElement | null) => {
    if (node) {
      node.focus()
    }
  }, [])

  const keyboardService = useKeyboardService()
  const shortcutLabel = useShortcutLabel()
  const searchToggleShortcut = useMemo(
    () => shortcutLabel(keyboardService.keyboardShortcutForCommand(SUPER_TOGGLE_SEARCH)),
    [keyboardService, shortcutLabel],
  )
  const toggleReplaceShortcut = useMemo(
    () => shortcutLabel(keyboardService.keyboardShortcutForCommand(SUPER_SEARCH_TOGGLE_REPLACE_MODE)),
    [keyboardService, shortcutLabel],
  )
  const caseSensitivityShortcut = useMemo(
    () => shortcutLabel(keyboardService.keyboardShortcutForCommand(SUPER_SEARCH_TOGGLE_CASE_SENSITIVE)),
    [keyboardService, shortcutLabel],
  )

  // Combine the lifecycle-animation ref (enter/exit) with our measuring ref.
  const setContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      setElement(node)
      panelRef.current = node
    },
    [setElement],
  )

  if (!isMounted) {
    return null
  }

  const startDrag = (event: React.PointerEvent) => {
    const rect = panelRef.current?.getBoundingClientRect()
    if (!rect) {
      return
    }
    ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
    // Convert the (possibly CSS-centered) current position into absolute coords
    // so dragging continues seamlessly from where it sits.
    setPanelPos({ x: rect.left, y: rect.top })
    dragRef.current = { sx: event.clientX, sy: event.clientY, ox: rect.left, oy: rect.top, moved: false }
  }
  const onDrag = (event: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag) {
      return
    }
    const dx = event.clientX - drag.sx
    const dy = event.clientY - drag.sy
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true
    }
    const rect = panelRef.current?.getBoundingClientRect()
    const w = rect?.width ?? 320
    const h = rect?.height ?? 80
    const x = Math.max(4, Math.min(window.innerWidth - w - 4, drag.ox + dx))
    const y = Math.max(4, Math.min(window.innerHeight - h - 4, drag.oy + dy))
    setPanelPos({ x, y })
  }
  const endDrag = (event: React.PointerEvent) => {
    ;(event.target as HTMLElement).releasePointerCapture?.(event.pointerId)
    dragRef.current = null
  }

  const isPositioned = panelPos !== null
  const containerStyle = isPositioned ? { left: panelPos.x, top: panelPos.y } : undefined
  const containerClassName = classNames(
    'fixed z-modal select-none font-sans',
    isPositioned ? '' : 'left-1/2 top-16 -translate-x-1/2',
  )
  // A z-index inside the editor cannot escape an ancestor stacking context.
  // Keep the movable panel in the page overlay layer; highlights remain in
  // their existing editor-relative portal below. Native fullscreen needs its
  // own root, because body children outside it are not painted.
  const ownerDocument = editor.getRootElement()?.ownerDocument ?? document
  const panelHost = fullscreenElement ?? ownerDocument.body
  const findLabel = t('ribbonGroup_find')
  const modeLabel = t(showReplaceMode ? 'ribbonFindReplace' : 'ribbonGroup_find')
  const matchCount = getMatchCounter(currentResultIndex, results.length, formatNumber)
  const matchAnnouncement = t(matchCount.current > 0 ? 'searchMatchPosition' : 'searchMatchTotal', {
    current: formatNumber(matchCount.current),
    total: formatNumber(matchCount.total),
  })
  const withShortcut = (action: string, shortcut: string) => {
    return shortcut ? t('searchShortcutHint', { action, shortcut }) : action
  }
  const enterKey = t('settings:shortcutKeyEnter')
  const shiftKey = t('settings:shortcutKeyShift')
  const ctrlKey = t('settings:shortcutKeyCtrl')

  if (isMinimized) {
    return createPortal(
      <>
        <div ref={setContainerRef} style={containerStyle} className={containerClassName} data-super-search-panel="true">
          <button
            type="button"
            onPointerDown={startDrag}
            onPointerMove={onDrag}
            onPointerUp={(event) => {
              const wasDrag = dragRef.current?.moved
              endDrag(event)
              // A click (no real drag) restores the panel.
              if (!wasDrag) {
                setIsMinimized(false)
              }
            }}
            title={t('searchBubbleHint')}
            aria-label={
              query.length > 0
                ? t('searchBubbleWithMatches', { find: findLabel, matches: matchAnnouncement })
                : findLabel
            }
            onClick={(event) => {
              if (event.detail === 0) {
                setIsMinimized(false)
              }
            }}
            className="border-border bg-default flex cursor-grab items-center gap-2 rounded-full border px-3 py-2 shadow-lg active:cursor-grabbing"
          >
            <Icon type="search" size="medium" className="text-info" />
            {query.length > 0 && (
              <bdi dir="ltr" aria-hidden="true" className="text-sm font-semibold">
                {matchCount.label}
              </bdi>
            )}
          </button>
        </div>
        {createPortal(
          <SearchHighlightRenderer shouldHighlightAll={shouldHighlightAll} ref={highlightRendererRef} />,
          editor.getRootElement()?.parentElement || document.body,
        )}
      </>,
      panelHost,
    )
  }

  return createPortal(
    <>
      <div
        role="dialog"
        aria-label={t(showReplaceMode ? 'searchFindReplaceInNote' : 'notes:findInNote')}
        data-super-search-panel="true"
        ref={setContainerRef}
        style={containerStyle}
        className={classNames(containerClassName, 'max-w-[calc(100vw-1rem)]')}
      >
        <div className="border-border bg-default overflow-hidden rounded border shadow-lg">
          <div
            onPointerDown={startDrag}
            onPointerMove={onDrag}
            onPointerUp={endDrag}
            className="border-border flex cursor-grab touch-none items-center justify-between gap-4 border-b px-2 py-1 active:cursor-grabbing"
          >
            <span className="text-sm font-semibold">{modeLabel}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="hover:bg-contrast flex items-center rounded p-1"
                onClick={() => setIsMinimized(true)}
                title={t('searchMinimize')}
                aria-label={t('searchMinimize')}
              >
                <span className="block h-0.5 w-3.5 rounded bg-current" />
              </button>
              <button
                type="button"
                className="hover:bg-contrast flex items-center rounded p-1"
                onClick={closeDialog}
                title={withShortcut(t('common:close'), searchToggleShortcut)}
                aria-label={t('common:close')}
              >
                <CloseIcon className="text-text h-4 w-4 fill-current" />
              </button>
            </div>
          </div>
          <div className="flex">
            {isEditable && (
              <button
                type="button"
                className="focus:ring-none border-border hover:bg-contrast focus:shadow-info border-e px-1 focus:shadow-inner"
                onClick={toggleReplaceMode}
                title={withShortcut(t('searchToggleReplace'), toggleReplaceShortcut)}
                aria-label={t('searchToggleReplace')}
                aria-pressed={showReplaceMode}
              >
                {isReplaceMode ? (
                  <ArrowDownIcon className="fill-text h-4 w-4" />
                ) : (
                  <ArrowRightIcon className="fill-text h-4 w-4 rtl:rotate-180" />
                )}
              </button>
            )}
            <div
              className="flex flex-col gap-2 px-2 py-2"
              onKeyDown={(event) => {
                if (event.key === KeyboardKey.Escape) {
                  closeDialog()
                }
              }}
            >
              <div className="flex items-center gap-2">
                <DecoratedInput
                  placeholder={t('search')}
                  aria-label={t('search')}
                  dir="auto"
                  className={{
                    container: classNames('flex-grow !text-[length:inherit]', !query.length && '!py-1'),
                    right: '!py-1',
                  }}
                  value={query}
                  onChange={setQuery}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && results.length) {
                      if (event.shiftKey) {
                        goToPrevResult()
                        return
                      }
                      goToNextResult()
                    }
                  }}
                  ref={focusOnMount}
                  right={[
                    <div
                      className="min-w-[7ch] flex-shrink-0 text-end whitespace-nowrap"
                      role="status"
                      aria-atomic="true"
                    >
                      {query.length > 0 && (
                        <>
                          <bdi dir="ltr" aria-hidden="true">
                            {matchCount.label}
                          </bdi>
                          <span className="sr-only">{matchAnnouncement}</span>
                        </>
                      )}
                    </div>,
                  ]}
                />
                <label
                  className={classNames(
                    'focus-within:ring-info focus-within:ring-offset-default relative flex items-center rounded border px-1.5 py-1 focus-within:ring-2 focus-within:ring-offset-2',
                    isCaseSensitive ? 'border-info bg-info text-info-contrast' : 'border-border hover:bg-contrast',
                  )}
                  title={withShortcut(t('files:matchCase'), caseSensitivityShortcut)}
                >
                  <input
                    type="checkbox"
                    className="absolute top-0 left-0 z-[1] m-0 h-full w-full cursor-pointer border border-transparent p-0 opacity-0 shadow-none outline-none"
                    checked={isCaseSensitive}
                    onChange={toggleCaseSensitivity}
                  />
                  <span aria-hidden>Aa</span>
                  <span className="sr-only">{t('files:matchCase')}</span>
                </label>
                <label
                  className={classNames(
                    'focus-within:ring-info focus-within:ring-offset-default relative flex items-center rounded border px-1.5 py-1 focus-within:ring-2 focus-within:ring-offset-2',
                    isWholeWord ? 'border-info bg-info text-info-contrast' : 'border-border hover:bg-contrast',
                  )}
                  title={t('searchWholeWord')}
                >
                  <input
                    type="checkbox"
                    className="absolute top-0 left-0 z-[1] m-0 h-full w-full cursor-pointer border border-transparent p-0 opacity-0 shadow-none outline-none"
                    checked={isWholeWord}
                    onChange={toggleWholeWord}
                  />
                  <span aria-hidden>ab</span>
                  <span className="sr-only">{t('searchWholeWord')}</span>
                </label>
                <label
                  className={classNames(
                    'focus-within:ring-info focus-within:ring-offset-default relative flex items-center rounded border px-1.5 py-1 focus-within:ring-2 focus-within:ring-offset-2',
                    isRegex ? 'border-info bg-info text-info-contrast' : 'border-border hover:bg-contrast',
                  )}
                  title={t('searchUseRegex')}
                >
                  <input
                    type="checkbox"
                    className="absolute top-0 left-0 z-[1] m-0 h-full w-full cursor-pointer border border-transparent p-0 opacity-0 shadow-none outline-none"
                    checked={isRegex}
                    onChange={toggleRegex}
                  />
                  <span aria-hidden>.*</span>
                  <span className="sr-only">{t('searchUseRegex')}</span>
                </label>
                <button
                  className="border-border hover:bg-contrast flex items-center rounded border p-1.5 disabled:cursor-not-allowed"
                  onClick={goToPrevResult}
                  disabled={results.length < 1}
                  title={withShortcut(t('files:previousMatch'), `${shiftKey} + ${enterKey}`)}
                  aria-label={t('files:previousMatch')}
                >
                  <ArrowUpIcon className="text-text h-4 w-4 fill-current" />
                </button>
                <button
                  className="border-border hover:bg-contrast flex items-center rounded border p-1.5 disabled:cursor-not-allowed"
                  onClick={goToNextResult}
                  disabled={results.length < 1}
                  title={withShortcut(t('files:nextMatch'), enterKey)}
                  aria-label={t('files:nextMatch')}
                >
                  <ArrowDownIcon className="text-text h-4 w-4 fill-current" />
                </button>
              </div>
              {regexError && (
                <div className="text-danger text-sm">
                  <div role="alert">{t('searchInvalidRegex')}</div>
                  <details>
                    <summary>{t('searchRegexDetails')}</summary>
                    <code dir="auto" className="break-all">
                      {regexError}
                    </code>
                  </details>
                </div>
              )}
              {showReplaceMode && (
                <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
                  <input
                    type="text"
                    placeholder={t('searchReplace')}
                    aria-label={t('searchReplaceWith')}
                    dir="auto"
                    value={replaceQuery}
                    onChange={(e) => {
                      setReplaceQuery(e.target.value)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && results.length) {
                        if (event.ctrlKey && event.altKey) {
                          replaceAllResults()
                          event.preventDefault()
                          return
                        }
                        replaceCurrentResult()
                        event.preventDefault()
                      }
                    }}
                    className="border-border bg-default rounded border p-1 px-2"
                    ref={focusOnMount}
                  />
                  <Button
                    small
                    onClick={replaceCurrentResult}
                    disabled={results.length < 1}
                    title={withShortcut(t('searchReplace'), `${ctrlKey} + ${enterKey}`)}
                  >
                    {t('searchReplace')}
                  </Button>
                  <Button
                    small
                    onClick={replaceAllResults}
                    disabled={results.length < 1}
                    title={withShortcut(t('searchReplaceAll'), `${ctrlKey} + Alt + ${enterKey}`)}
                  >
                    {t('searchReplaceAll')}
                  </Button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-2">
                  <input
                    className="accent-info h-4 w-4 rounded"
                    type="checkbox"
                    checked={shouldHighlightAll}
                    onChange={(e) => setShouldHighlightAll(e.target.checked)}
                  />
                  <div>{t('searchHighlightAll')}</div>
                </label>
                {!canUseCSSHiglights && (
                  <StyledTooltip
                    label={t('searchHighlightPerformance')}
                    localizeLabel={false}
                    className="!z-modal"
                    showOnMobile
                  >
                    <button className="cursor-default">
                      <Icon type="info" size="medium" />
                    </button>
                  </StyledTooltip>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {createPortal(
        <SearchHighlightRenderer shouldHighlightAll={shouldHighlightAll} ref={highlightRendererRef} />,
        editor.getRootElement()?.parentElement || document.body,
      )}
    </>,
    panelHost,
  )
}
