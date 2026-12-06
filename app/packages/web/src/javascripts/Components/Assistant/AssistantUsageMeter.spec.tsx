/**
 * @jest-environment jsdom
 *
 * AssistantUsageMeter reset-clause guard. When the rolling window has already
 * elapsed, formatResetDuration returns 'now' — the meter must NOT print the
 * nonsensical "resets in now". A still-open window keeps the "resets in …" hint.
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import AssistantUsageMeter from '@/Components/Assistant/AssistantUsageMeter'
import { TokenWindowUsage } from '@/Assistant/usageMeter'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const window = (over: Partial<TokenWindowUsage>): TokenWindowUsage => ({
  usedTokens: 100,
  limitTokens: 1000,
  resetsAt: new Date().toISOString(),
  ...over,
})

const render = (props: Parameters<typeof AssistantUsageMeter>[0]): HTMLElement => {
  act(() => {
    root.render(createElement(AssistantUsageMeter, props))
  })
  return container
}

const expand = () => act(() => container.querySelector<HTMLButtonElement>('[aria-label="Usage details"]')!.click())

describe('AssistantUsageMeter', () => {
  it('shows actual call input/output and reported totals without inventing a context limit', () => {
    const el = render({
      fiveHour: undefined,
      weekly: undefined,
      chat: { calls: 2, reportedCalls: 1, input: 100, output: 25, last: { input: 100, output: 25 } },
    })
    expect(el.textContent).not.toContain('Last call')
    expand()
    expect(el.textContent).toContain('Last call · In 100 · Out 25')
    expect(el.textContent).toContain('This open chat · In 100 · Out 25 · 1/2 calls reported')
    expect(el.textContent).toContain('Input context · 100 · limit not reported')
    expect(el.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('shows known context percentage only from a reported limit, alongside existing account windows', () => {
    const el = render({
      fiveHour: window({}),
      weekly: undefined,
      chat: { calls: 1, reportedCalls: 1, last: { input: 80, output: 12, contextLimit: 100 } },
    })
    expand()
    expect(el.textContent).toContain('Input context · 80 / 100 (80%)')
    expect(el.querySelector('[aria-label="Last call input context usage"]')?.getAttribute('aria-valuenow')).toBe('80')
    expect(el.querySelector('[aria-label="5-hour AI token usage"]')).not.toBeNull()
    expect(el.querySelector('[aria-label="AI token limits"]')?.textContent).toContain('5h100 / 1K')
    expect(el.textContent).not.toContain('WeeklyUnavailable')
    expect(el.textContent).toContain('5h remaining: 900 tokens.')
    expect(el.querySelector('[aria-label="5-hour AI token usage"]')?.getAttribute('aria-valuetext')).toContain(
      '100 / 1K tokens (10%)',
    )
  })

  it('shows missing latest token reports as unknown even when earlier chat totals exist', () => {
    const el = render({
      fiveHour: undefined,
      weekly: undefined,
      chat: { calls: 2, reportedCalls: 1, input: 100, output: 25, last: {} },
    })
    expand()
    expect(el.textContent).toContain('Last call · In not reported · Out not reported')
    expect(el.textContent).toContain('This open chat · In 100 · Out 25')
  })
  it('does NOT render the reset clause for an already-elapsed window', () => {
    const el = render({
      fiveHour: window({ resetsAt: new Date(Date.now() - 60_000).toISOString() }),
      weekly: undefined,
    })
    expect(el.querySelector('[aria-label="5-hour AI token usage"]')?.getAttribute('title')).not.toContain('resets')
  })

  it('renders the "resets in …" hint for a still-open window', () => {
    const el = render({
      fiveHour: window({ resetsAt: new Date(Date.now() + 45 * 60_000).toISOString() }),
      weekly: undefined,
    })
    const detail = el.querySelector('[aria-label="5-hour AI token usage"]')?.getAttribute('title')
    expect(detail).toContain('resets in')
    expect(detail).not.toContain('resets in now')
  })

  it('updates usage counts and accessibility copy without closing the details', async () => {
    const el = render({
      fiveHour: window({
        usedTokens: 1250,
        limitTokens: 2000,
        resetsAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
      weekly: window({ unavailable: true }),
      chat: { calls: 2, reportedCalls: 1, input: 1250, output: 25, last: { input: 1250, contextLimit: 2000 } },
    })
    expand()
    const toggle = el.querySelector('button')!
    act(() => toggle.focus())

    await act(async () => {
      await changeLanguage('pt-PT')
    })

    const localized = new Intl.NumberFormat('pt-PT', { notation: 'compact', maximumFractionDigits: 1 }).format(1250)
    expect(el.querySelector('button')).toBe(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(toggle)
    expect(el.textContent).toContain('Última chamada')
    expect(el.textContent).toContain(localized)
    expect(el.textContent).toContain('Indisponível')
    expect(el.querySelector('[aria-valuenow="63"]')?.getAttribute('title')).toContain('renova em')
  })
})
