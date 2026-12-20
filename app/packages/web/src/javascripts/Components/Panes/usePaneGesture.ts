import { useStateRef } from '@/Hooks/useStateRef'
import { useEffect, useRef, useState } from 'react'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'
import { useApplication } from '../ApplicationProvider'
import { ApplicationEvent, PrefKey, PrefDefaults } from '@standardrednotes/snjs'
import { getScrollParent } from '@/Utils'
import { SupportsPassiveListeners } from '@/Constants/Constants'
import { isInterfaceRTL } from '@/Hooks/useInterfaceRTL'

export const usePaneSwipeGesture = (
  inlineDirection: 'inline-start' | 'inline-end',
  onSwipeEnd: (element: HTMLElement) => void,
  options?: {
    gesture?: 'swipe' | 'pan'
    requiresStartFromEdge?: boolean
  },
) => {
  const { gesture = 'pan', requiresStartFromEdge = true } = options || {}
  const application = useApplication()

  const underlayElementRef = useRef<HTMLElement | null>(null)
  const [element, setElement] = useState<HTMLElement | null>(null)

  const onSwipeEndRef = useStateRef(onSwipeEnd)
  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

  const adjustedGesture = gesture === 'pan' && prefersReducedMotion ? 'swipe' : gesture

  const [isEnabled, setIsEnabled] = useState(() =>
    application.getPreference(PrefKey.PaneGesturesEnabled, PrefDefaults[PrefKey.PaneGesturesEnabled]),
  )
  useEffect(() => {
    return application.addSingleEventObserver(ApplicationEvent.PreferencesChanged, async () => {
      setIsEnabled(application.getPreference(PrefKey.PaneGesturesEnabled, PrefDefaults[PrefKey.PaneGesturesEnabled]))
    })
  }, [application])

  useEffect(() => {
    if (!element) {
      return
    }

    if (!isMobileScreen) {
      return
    }

    if (!isEnabled) {
      return
    }

    underlayElementRef.current = element.parentElement?.querySelector(`[data-pane-underlay="${element.id}"]`) || null

    let startX = 0
    let startTimestamp = Date.now()
    let clientX = 0
    let moveTimestamp = startTimestamp
    let closestScrollContainer: HTMLElement | null
    let scrollContainerAxis: 'x' | 'y' | null = null
    let scrollContainerInitialOverflowY: string | null = null
    let canceled = false

    const TouchMoveThreshold = requiresStartFromEdge ? 25 : 45
    let direction: 'left' | 'right' = 'right'
    let touchStartThreshold = 0

    const scrollListener = (event: Event) => {
      canceled = true

      setTimeout(() => {
        if ((event.target as HTMLElement).style.overflowY === 'hidden') {
          canceled = false
        }
      }, 5)
    }

    const touchStartListener = (event: TouchEvent) => {
      // A second finger starts a new touchstart mid-gesture. Release first, or
      // the `hidden` this gesture wrote is recorded as the "initial" value and
      // restored as such at the end.
      releaseScrollContainer()
      startX = 0
      clientX = 0
      startTimestamp = Date.now()
      moveTimestamp = startTimestamp
      scrollContainerAxis = null
      scrollContainerInitialOverflowY = null
      canceled = false

      const touch = event.touches[0]
      direction = (inlineDirection === 'inline-end') !== isInterfaceRTL() ? 'right' : 'left'
      touchStartThreshold = direction === 'right' ? 25 : window.innerWidth - 25
      startX = touch.clientX
      clientX = touch.clientX

      const isStartOutOfThreshold =
        (direction === 'right' && startX > touchStartThreshold) ||
        (direction === 'left' && startX < touchStartThreshold)

      if (isStartOutOfThreshold && requiresStartFromEdge) {
        canceled = true
        return
      }

      closestScrollContainer = getScrollParent(event.target as HTMLElement)
      if (closestScrollContainer) {
        scrollContainerInitialOverflowY = closestScrollContainer.style.overflowY
        closestScrollContainer.addEventListener(
          'scroll',
          scrollListener,
          SupportsPassiveListeners ? { passive: true } : false,
        )

        if (closestScrollContainer.scrollWidth > closestScrollContainer.clientWidth) {
          scrollContainerAxis = 'x'
        }
      }

      element.style.willChange = 'transform'
    }

    const updateElement = (x: number) => {
      if (!underlayElementRef.current) {
        const underlayElement = document.createElement('div')
        underlayElement.style.position = 'fixed'
        underlayElement.style.top = '0'
        underlayElement.style.left = '0'
        underlayElement.style.width = '100%'
        underlayElement.style.height = '100%'
        if (adjustedGesture === 'pan') {
          underlayElement.style.backgroundColor = '#000'
        } else {
          underlayElement.style.background =
            direction === 'right'
              ? 'linear-gradient(to right, rgba(0, 0, 0, 0.75), rgba(0, 0, 0, 0))'
              : 'linear-gradient(to left, rgba(0, 0, 0, 0.75), rgba(0, 0, 0, 0))'
          underlayElement.style.pointerEvents = 'none'
        }
        underlayElement.style.opacity = '0'
        underlayElement.style.willChange = 'opacity'
        underlayElement.setAttribute('role', 'presentation')
        underlayElement.ariaHidden = 'true'
        underlayElement.setAttribute('data-pane-underlay', element.id)

        if (adjustedGesture === 'pan') {
          element.before(underlayElement)
        } else {
          element.after(underlayElement)
        }
        underlayElementRef.current = underlayElement
      }

      if (adjustedGesture === 'pan') {
        element.animate(
          [
            {
              transform: `translate3d(${x}px, 0, 0)`,
            },
          ],
          {
            duration: 0,
            fill: 'forwards',
          },
        )
      }

      const percent =
        adjustedGesture === 'pan'
          ? Math.min(window.innerWidth / Math.abs(x) / 10, 0.65)
          : Math.min(Math.abs(x) / 100, 0.65)
      underlayElementRef.current.animate([{ opacity: percent }], {
        duration: 0,
        fill: 'forwards',
      })
    }

    const touchMoveListener = (event: TouchEvent) => {
      if (scrollContainerAxis === 'x') {
        return
      }

      if (canceled) {
        return
      }

      const touch = event.touches[0]
      clientX = touch.clientX
      moveTimestamp = Date.now()

      const deltaX = clientX - startX

      if ((direction === 'right' ? deltaX : -deltaX) < TouchMoveThreshold) {
        return
      }

      const timestampDelta = moveTimestamp - startTimestamp
      const movedAwayFromEdge = direction === 'right' ? clientX > touchStartThreshold : clientX < touchStartThreshold
      const canDisableScroll = requiresStartFromEdge || (timestampDelta > 150 && movedAwayFromEdge)

      if (closestScrollContainer && closestScrollContainer.style.overflowY !== 'hidden' && canDisableScroll) {
        closestScrollContainer.style.overflowY = 'hidden'
      }

      if (document.activeElement) {
        ;(document.activeElement as HTMLElement).blur()
      }

      if (adjustedGesture === 'pan') {
        const x =
          direction === 'right' ? Math.max(deltaX - TouchMoveThreshold, 0) : Math.min(deltaX + TouchMoveThreshold, 0)
        updateElement(x)
      } else {
        const x = direction === 'right' ? Math.max(deltaX, 0) : Math.min(deltaX, 0)
        updateElement(x)
      }
    }

    const disposeUnderlay = () => {
      if (!underlayElementRef.current) {
        return
      }

      underlayElementRef.current
        .animate([{ opacity: 0 }], {
          easing: 'cubic-bezier(.36,.66,.04,1)',
          duration: 500,
          fill: 'forwards',
        })
        .finished.then(() => {
          if (underlayElementRef.current) {
            underlayElementRef.current.remove()
            underlayElementRef.current = null
          }
        })
        .catch(console.error)
    }

    /**
     * Hands the scroll container back. A swipe that got far enough sets the
     * container's `overflow-y` to `hidden` so the pane can follow the finger;
     * this is the only place that undoes it.
     */
    const releaseScrollContainer = () => {
      if (closestScrollContainer) {
        closestScrollContainer.removeEventListener('scroll', scrollListener)
        if (closestScrollContainer.style.overflowY === 'hidden') {
          closestScrollContainer.style.overflowY = scrollContainerInitialOverflowY || ''
        }
      }
      closestScrollContainer = null
    }

    const touchEndListener = () => {
      releaseScrollContainer()

      if (canceled) {
        updateElement(0)
        disposeUnderlay()
        return
      }

      const deltaX = clientX - startX

      element.style.willChange = ''

      if ((direction === 'right' ? deltaX : -deltaX) > window.innerWidth / 2.5) {
        onSwipeEndRef.current(element)
      } else {
        updateElement(0)
      }

      disposeUnderlay()
    }

    /**
     * iOS ends a touch with `touchcancel`, not `touchend`, whenever the system
     * takes the gesture over — Safari's own edge-swipe back gesture starts in
     * the very strip this gesture listens to. Without this listener the note's
     * scroller kept `overflow-y: hidden` for good: it could no longer scroll,
     * so every later swipe in the note scrolled the page body instead. A
     * cancelled gesture never navigates; it only puts things back.
     */
    const touchCancelListener = () => {
      releaseScrollContainer()
      element.style.willChange = ''
      if (underlayElementRef.current) {
        updateElement(0)
        disposeUnderlay()
      }
    }

    element.addEventListener('touchstart', touchStartListener, SupportsPassiveListeners ? { passive: true } : false)
    element.addEventListener('touchmove', touchMoveListener, SupportsPassiveListeners ? { passive: true } : false)
    element.addEventListener('touchend', touchEndListener, SupportsPassiveListeners ? { passive: true } : false)
    element.addEventListener('touchcancel', touchCancelListener, SupportsPassiveListeners ? { passive: true } : false)

    return () => {
      element.removeEventListener('touchstart', touchStartListener)
      element.removeEventListener('touchmove', touchMoveListener)
      element.removeEventListener('touchend', touchEndListener)
      element.removeEventListener('touchcancel', touchCancelListener)
      releaseScrollContainer()
      disposeUnderlay()
    }
  }, [inlineDirection, element, isMobileScreen, onSwipeEndRef, isEnabled, adjustedGesture, requiresStartFromEdge])

  return [setElement] as const
}
