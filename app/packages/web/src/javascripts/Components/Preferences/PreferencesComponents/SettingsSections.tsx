import { useEffect, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'

type Props = { pane: RefObject<HTMLDivElement | null>; content: RefObject<HTMLDivElement | null>; wide: boolean }

export default function SettingsSections({ pane, content, wide }: Props) {
  const { t } = useTranslation('editor')
  const [sections, setSections] = useState<{ target: HTMLElement; label: string }[]>([])
  const [active, setActive] = useState(0)
  useEffect(() => {
    const root = pane.current
    const body = content.current
    if (!root || !body || typeof ResizeObserver === 'undefined') {
      return
    }
    let frame = 0
    let entries: typeof sections = []
    const update = () => {
      if (!entries.length) {
        return
      }
      const top = root.getBoundingClientRect().top + 72
      let index = 0
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].target.getBoundingClientRect().top <= top) {
          index = i
        }
      }
      if (root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 2) {
        index = Math.max(0, entries.length - 1)
      }
      setActive(index)
    }
    const measure = () => {
      frame = 0
      const enoughWidth = root.clientWidth >= (wide ? 1216 : 752)
      entries =
        enoughWidth && body.scrollHeight > root.clientHeight
          ? Array.from(body.querySelectorAll<HTMLElement>('h2, [data-settings-section]'))
              .filter(
                (node) => node.getClientRects().length && !node.closest('[hidden],[aria-hidden=true],[role=dialog]'),
              )
              .map((target) => ({ target, label: target.textContent?.trim() ?? '' }))
              .filter((row) => row.label)
          : []
      if (entries.length < 3) {
        entries = []
      }
      setSections((current) =>
        current.length === entries.length &&
        current.every((entry, i) => entry.target === entries[i].target && entry.label === entries[i].label)
          ? current
          : entries,
      )
      update()
    }
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(measure)
      }
    }
    const resize = new ResizeObserver(schedule)
    resize.observe(root)
    resize.observe(body)
    const changes = new MutationObserver(schedule)
    changes.observe(body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'open', 'aria-hidden'],
    })
    root.addEventListener('scroll', update, { passive: true })
    measure()
    return () => {
      resize.disconnect()
      changes.disconnect()
      cancelAnimationFrame(frame)
      root.removeEventListener('scroll', update)
    }
  }, [pane, content, wide])
  if (!sections.length) return null
  return (
    <nav
      aria-label={t('tableOfContents')}
      className="border-border bg-default sticky top-6 ms-4 max-h-[calc(100%-3rem)] w-48 shrink-0 self-start overflow-y-auto rounded-lg border p-2 text-sm shadow-sm"
    >
      <div className="text-passive-0 px-2 py-1 text-xs font-semibold">{t('tableOfContents')}</div>
      {sections.map(({ label, target }, index) => (
        <button
          type="button"
          key={index}
          aria-current={index === active ? 'location' : undefined}
          className="hover:bg-contrast aria-current:bg-info-backdrop aria-current:text-info block w-full rounded px-2 py-1.5 text-start break-words"
          onClick={() => {
            const root = pane.current
            if (!root || !target.isConnected) {
              return
            }
            root.scrollTop += target.getBoundingClientRect().top - root.getBoundingClientRect().top - 60
            target.tabIndex = -1
            target.focus({ preventScroll: true })
          }}
        >
          {label}
        </button>
      ))}
    </nav>
  )
}
