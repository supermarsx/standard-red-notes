/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { useNativeTooltips } from './useNativeTooltips'

function Fixture() {
  useNativeTooltips()
  return (
    <>
      <button title="Delete card" data-localize-tooltip="">
        <span>Built-in action</span>
      </button>
      <button title="Delete card">User-supplied name</button>
      <button title="Delete card" data-styled-tooltip-anchor="">
        Already has a custom tooltip
      </button>
      <button title="Close" data-localize-tooltip="">
        Another built-in action
      </button>
      <button title="Only the device saving changes for this room can change the title" data-localize-tooltip="">
        Read-only note title
      </button>
    </>
  )
}

const tooltip = () => document.querySelector('.srn-native-tooltip')

it('themes native titles, translates only built-in text, and skips existing custom tooltips', async () => {
  initializeI18n()
  await i18n.changeLanguage('pt-PT')
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  const priorActEnvironment = environment.IS_REACT_ACT_ENVIRONMENT
  environment.IS_REACT_ACT_ENVIRONMENT = true

  const hover = (element: Element) => {
    element.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
    jest.advanceTimersByTime(500)
  }
  const leave = (element: Element) => element.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }))

  try {
    act(() => root.render(<Fixture />))
    const [builtIn, userSupplied, custom, existingTranslation, collaborationTitle] =
      container.querySelectorAll('button')
    hover(builtIn.querySelector('span')!)
    expect(tooltip()?.classList.contains('srn-tooltip-surface')).toBe(true)
    expect(tooltip()?.textContent).toBe('Eliminar cartão')
    expect(builtIn.title).toBe('')

    await i18n.changeLanguage('en')
    expect(tooltip()?.textContent).toBe('Delete card')
    leave(builtIn)
    expect(tooltip()).toBeNull()
    expect(builtIn.title).toBe('Delete card')

    await i18n.changeLanguage('pt-PT')
    hover(userSupplied)
    expect(tooltip()?.textContent).toBe('Delete card')

    hover(custom)
    expect(tooltip()).toBeNull()

    await i18n.changeLanguage('fr')
    hover(existingTranslation)
    expect(tooltip()?.textContent).toBe('Fermer')

    hover(collaborationTitle)
    await changeLanguage('ja')
    expect(tooltip()?.textContent).toBe('このルームの変更を保存している端末だけがタイトルを変更できます')
  } finally {
    act(() => root.unmount())
    container.remove()
    environment.IS_REACT_ACT_ENVIRONMENT = priorActEnvironment
    jest.useRealTimers()
    await i18n.changeLanguage('en')
  }
})
