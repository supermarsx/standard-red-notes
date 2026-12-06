/** @jest-environment jsdom */
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import {
  $createNodeSelection,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $setSelection,
  SKIP_DOM_SELECTION_TAG,
  type LexicalEditor,
} from 'lexical'
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { $createClockNode, $isClockNode, ClockNode, DEFAULT_CLOCK_DATA } from './ClockNode'

jest.mock('@/Components/ApplicationProvider', () => ({
  useApplication: () => ({ getValue: () => ({ timeZone: 'Asia/Tokyo' }) }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const start = new Date('2026-06-21T23:13:04Z')
const clocks = [
  { ...DEFAULT_CLOCK_DATA },
  { ...DEFAULT_CLOCK_DATA, timeZone: 'Etc/UTC', hour24: false },
  { ...DEFAULT_CLOCK_DATA, worldClock: true },
]

function formattedTime(date: Date, locale: string, timeZone: string, hour12 = false) {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12,
  }).format(date)
}

it('updates clock controls and time labels without changing the configured zones, selection or tick', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  jest.useFakeTimers({ now: start })
  const intervals = jest.spyOn(globalThis, 'setInterval')
  let editor!: LexicalEditor
  const keys: string[] = []
  function Seed() {
    const [composerEditor] = useLexicalComposerContext()
    useEffect(() => {
      editor = composerEditor
      editor.update(
        () => {
          const nodes = clocks.map((data) => $createClockNode(data))
          keys.push(...nodes.map((node) => node.getKey()))
          $getRoot()
            .clear()
            .append(...nodes)
          const selection = $createNodeSelection()
          selection.add(keys[1])
          $setSelection(selection)
        },
        { discrete: true, tag: SKIP_DOM_SELECTION_TAG },
      )
    }, [composerEditor])
    return null
  }

  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'clock-locale',
            nodes: [ClockNode],
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable aria-label="Editor" />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <Seed />
        </LexicalComposer>,
      )
    })
    const [configured, pinned, world] = container.querySelectorAll('[data-clock-block]')
    const pinnedZone = pinned.querySelector('select')!
    const configuredZone = configured.querySelector('select')!
    const originalPinnedOption = pinnedZone.selectedOptions[0]
    pinnedZone.focus()
    expect(configuredZone.value).toBe('')
    expect(pinnedZone.value).toBe('Etc/UTC')
    expect(configured.textContent).toContain(formattedTime(start, 'en-US', 'Asia/Tokyo'))
    expect(pinned.textContent).toContain(formattedTime(start, 'en-US', 'Etc/UTC', true))
    expect(world.textContent).toContain('World clock')
    const scheduledTicks = () => intervals.mock.calls.filter(([, ms]) => ms === 1000).length
    expect(scheduledTicks()).toBe(3)

    await act(() => changeLanguage('pt-PT'))
    expect(configured.querySelector('select')).toBe(configuredZone)
    expect(configuredZone.value).toBe('')
    expect(configuredZone.selectedOptions[0].textContent).toMatch(/^Fuso configurado/)
    const tokyoName = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Asia/Tokyo', timeZoneName: 'longGeneric' })
      .formatToParts(start)
      .find((part) => part.type === 'timeZoneName')?.value
    expect(configuredZone.selectedOptions[0].textContent).toContain(tokyoName)
    expect(pinned.querySelector('select')).toBe(pinnedZone)
    expect(pinnedZone.selectedOptions[0]).toBe(originalPinnedOption)
    expect(document.activeElement).toBe(pinnedZone)
    expect(pinnedZone.labels?.[0].firstChild?.textContent).toBe('Fuso horário')
    expect(configured.textContent).toContain(
      new Intl.DateTimeFormat('pt-PT', {
        timeZone: 'Asia/Tokyo',
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(start),
    )
    expect(configured.textContent).toContain('Relógio')
    expect(world.textContent).toContain('Relógio mundial')
    expect(world.textContent).toContain(
      new Intl.DateTimeFormat('pt-PT', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        timeZoneName: 'shortOffset',
      })
        .formatToParts(start)
        .find((part) => part.type === 'timeZoneName')?.value,
    )
    expect(scheduledTicks()).toBe(3)

    await act(() => changeLanguage('ar'))
    act(() => jest.advanceTimersByTime(1000))
    expect(pinned.textContent).toContain(formattedTime(new Date(start.getTime() + 1000), 'ar', 'Etc/UTC', true))
    expect(pinnedZone.value).toBe('Etc/UTC')
    expect(pinnedZone.labels?.[0].firstChild?.textContent).toBe('المنطقة الزمنية')
    expect(document.activeElement).toBe(pinnedZone)
    expect(scheduledTicks()).toBe(3)
    editor.getEditorState().read(() => {
      const selection = $getSelection()
      expect($isNodeSelection(selection) && selection.has(keys[1])).toBe(true)
      const exported = keys.map((key) => {
        const node = $getNodeByKey(key)
        return $isClockNode(node) ? node.exportJSON().data : undefined
      })
      expect(exported).toEqual(clocks)
    })
  } finally {
    await act(async () => root.unmount())
    container.remove()
    intervals.mockRestore()
    jest.useRealTimers()
    await changeLanguage('en-US')
  }
})
