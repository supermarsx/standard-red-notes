/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import { ReactNode, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import { KeyboardKey } from '@standardrednotes/ui-services'

function PortalImpl({
  onClose,
  children,
  title,
  closeOnClickOutside,
}: {
  children: ReactNode
  closeOnClickOutside: boolean
  onClose: () => void
  title: ReactNode
}) {
  const { t } = useTranslation('common')
  const titleId = useId()
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (modalRef.current !== null) {
      modalRef.current.focus()
    }
  }, [])

  useEffect(() => {
    let modalOverlayElement: HTMLElement | null = null

    const keydownHandler = (event: KeyboardEvent) => {
      if (event.key === KeyboardKey.Escape) {
        onClose()
      }
    }

    const clickOutsideHandler = (event: MouseEvent) => {
      const target = event.target
      if (modalRef.current !== null && !modalRef.current.contains(target as Node) && closeOnClickOutside) {
        onClose()
      }
    }

    if (modalRef.current !== null) {
      modalOverlayElement = modalRef.current.parentElement
      if (modalOverlayElement !== null) {
        modalOverlayElement.addEventListener('click', clickOutsideHandler)
      }
    }

    window.addEventListener('keydown', keydownHandler)

    return () => {
      window.removeEventListener('keydown', keydownHandler)
      if (modalOverlayElement !== null) {
        modalOverlayElement.removeEventListener('click', clickOutsideHandler)
      }
    }
  }, [closeOnClickOutside, onClose])

  return (
    <div
      className="z-modal fixed inset-0 flex flex-col items-center justify-center bg-[rgba(0,0,0,0.65)]"
      role="dialog"
      aria-labelledby={titleId}
    >
      <div
        className="border-border bg-default relative flex min-w-[min(80vw,_20rem)] flex-col rounded border"
        tabIndex={-1}
        ref={modalRef}
      >
        <div className="border-border flex items-center justify-between border-b px-3.5 py-2">
          <div id={titleId} className="text-sm font-semibold">
            {title}
          </div>
          <button
            type="button"
            tabIndex={0}
            className="hover:bg-contrast ms-2 rounded p-1 font-bold"
            aria-label={t('close')}
            onClick={onClose}
          >
            <Icon type="close" />
          </button>
        </div>
        <div className="px-3.5 py-3">{children}</div>
      </div>
    </div>
  )
}

export default function Modal({
  onClose,
  children,
  title,
  closeOnClickOutside = true,
}: {
  children: ReactNode
  closeOnClickOutside?: boolean
  onClose: () => void
  title: ReactNode
}): ReactNode {
  const [containerElement, setContainerElement] = useState<HTMLElement | undefined>()

  useEffect(() => {
    // Overlay over the whole app (centered in the viewport), not just the note
    // editor pane — portal to the body and position fixed.
    setContainerElement(document.body)
  }, [])

  if (!containerElement) {
    return null
  }

  return createPortal(
    <PortalImpl onClose={onClose} title={title} closeOnClickOutside={closeOnClickOutside}>
      {children}
    </PortalImpl>,
    containerElement,
  )
}
