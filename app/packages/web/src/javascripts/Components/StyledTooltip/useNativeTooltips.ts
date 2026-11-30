import { useEffect } from 'react'
import i18n from '@/Internationalization/i18n'
import { translateTooltip } from './translateTooltip'

/** One delegated tooltip for native titles, including controls in app portals. */
export function useNativeTooltips() {
  useEffect(() => {
    const tooltip = document.createElement('div')
    tooltip.className = 'srn-tooltip-surface srn-native-tooltip'
    tooltip.setAttribute('role', 'tooltip')
    tooltip.setAttribute('aria-hidden', 'true')
    let anchor: Element | undefined
    let title: string | null = null
    let timeout: number | undefined
    let source: 'pointer' | 'focus' | undefined
    const titleObserver = new MutationObserver(() => {
      const updated = anchor?.getAttribute('title')
      if (updated === '') {
        return
      }
      if (!updated) {
        close()
        return
      }
      title = updated
      if (source === 'pointer') {
        anchor?.setAttribute('title', '')
      }
      if (tooltip.isConnected) {
        show()
      }
    })

    const close = () => {
      window.clearTimeout(timeout)
      titleObserver.disconnect()
      tooltip.remove()
      if (source === 'pointer' && anchor?.getAttribute('title') === '' && title) {
        anchor.setAttribute('title', title)
      }
      anchor = undefined
      title = null
      source = undefined
    }

    const show = () => {
      if (!anchor?.isConnected || !title) {
        close()
        return
      }
      if (anchor.closest('[data-styled-tooltip-anchor]')) {
        return
      }

      const currentTitle = anchor.getAttribute('title')
      if (source === 'pointer' && currentTitle !== '') {
        if (!currentTitle) {
          close()
          return
        }
        title = currentTitle
        anchor.setAttribute('title', '')
      }
      const text = anchor.hasAttribute('data-localize-tooltip') ? translateTooltip(title, i18n) : title
      tooltip.textContent = text
      tooltip.dir = 'auto'
      document.body.append(tooltip)

      const bounds = anchor.getBoundingClientRect()
      const { width, height } = tooltip.getBoundingClientRect()
      const margin = 8
      const left = Math.max(
        margin,
        Math.min(bounds.left + (bounds.width - width) / 2, window.innerWidth - width - margin),
      )
      const below = bounds.bottom + margin
      const top = below + height <= window.innerHeight - margin ? below : Math.max(margin, bounds.top - height - margin)
      tooltip.style.left = `${left}px`
      tooltip.style.top = `${top}px`
    }

    const open = (target: EventTarget | null, nextSource: 'pointer' | 'focus') => {
      const nextAnchor = target instanceof Element ? target.closest('[title]') : null
      if (nextAnchor === anchor && nextSource === source) {
        return
      }
      close()
      const nextTitle = nextAnchor?.getAttribute('title')
      if (!nextAnchor || !nextTitle?.trim() || nextAnchor.matches('iframe')) {
        return
      }
      anchor = nextAnchor
      title = nextTitle
      source = nextSource
      if (source === 'pointer') {
        anchor.setAttribute('title', '')
      }
      titleObserver.observe(anchor, { attributes: true, attributeFilter: ['title'] })
      timeout = window.setTimeout(show, 500)
    }

    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        open(event.target, 'pointer')
      }
    }
    const out = (event: PointerEvent) => {
      if (source === 'pointer' && !(event.relatedTarget instanceof Node && anchor?.contains(event.relatedTarget))) {
        close()
      }
    }
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(':focus-visible')) {
        open(event.target, 'focus')
      }
    }
    const blur = () => {
      if (source === 'focus') {
        close()
      }
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close()
      }
    }
    const updateLanguage = () => {
      if (tooltip.isConnected) {
        show()
      }
    }

    document.addEventListener('pointerover', over, true)
    document.addEventListener('pointerout', out, true)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', blur)
    document.addEventListener('keydown', keydown)
    document.addEventListener('scroll', close, true)
    document.addEventListener('click', close, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    i18n.on('languageChanged', updateLanguage)
    return () => {
      close()
      document.removeEventListener('pointerover', over, true)
      document.removeEventListener('pointerout', out, true)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', blur)
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('scroll', close, true)
      document.removeEventListener('click', close, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
      i18n.off('languageChanged', updateLanguage)
    }
  }, [])
}
