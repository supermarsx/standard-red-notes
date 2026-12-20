/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import SettingsTabBar from './SettingsTabBar'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('reveals only the clipped portion of a selected tab on either edge without scrolling the pane', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = (activeTab: string) =>
    act(async () =>
      root.render(
        <SettingsTabBar state={{ activeTab, setActiveTab: jest.fn() }}>
          {['first', 'middle', 'last'].map((id) => (
            <button key={id} role="tab" aria-selected={activeTab === id}>
              {id}
            </button>
          ))}
        </SettingsTabBar>,
      ),
    )
  const original = window.matchMedia
  window.matchMedia = jest.fn().mockReturnValue({ matches: true })
  try {
    await render('middle')
    const row = host.firstElementChild as HTMLElement
    row.scrollBy = jest.fn()
    row.getBoundingClientRect = () => new DOMRect(100, 0, 300, 40)
    row.querySelectorAll('button').forEach((tab, index) => {
      tab.getBoundingClientRect = () => new DOMRect(50 + index * 160, 0, 100, 40)
    })
    await render('last')
    expect(row.scrollBy).toHaveBeenCalledWith({ left: 70, behavior: 'smooth' })
    await render('middle')
    expect(row.scrollBy).toHaveBeenCalledTimes(1)
    window.matchMedia = jest.fn().mockReturnValue({ matches: false })
    await render('first')
    expect(row.scrollBy).toHaveBeenLastCalledWith({ left: -50, behavior: 'instant' })
  } finally {
    window.matchMedia = original
    await act(async () => root.unmount())
  }
})
