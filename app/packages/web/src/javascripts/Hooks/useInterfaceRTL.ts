import { useSyncExternalStore } from 'react'

export const isInterfaceRTL = () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl'

export function inlineArrow(key: string) {
  if (key === 'ArrowLeft') {
    return isInterfaceRTL() ? 'end' : 'start'
  }
  if (key === 'ArrowRight') {
    return isInterfaceRTL() ? 'start' : 'end'
  }
  return undefined
}

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] })
  return () => observer.disconnect()
}

export const useInterfaceRTL = () => useSyncExternalStore(subscribe, isInterfaceRTL, () => false)
