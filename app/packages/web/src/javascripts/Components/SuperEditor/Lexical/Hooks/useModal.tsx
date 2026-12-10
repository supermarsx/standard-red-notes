/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Translation } from 'react-i18next'

import Modal from '../UI/Modal'

export const editorModalTitle = (key: string) => <Translation ns="editor">{(t) => t(key)}</Translation>

export default function useModal(): [
  React.JSX.Element | null,
  (title: ReactNode, showModal: (onClose: () => void) => React.JSX.Element) => void,
] {
  const [modalContent, setModalContent] = useState<null | {
    closeOnClickOutside: boolean
    content: React.JSX.Element
    title: ReactNode
  }>(null)

  const onClose = useCallback(() => {
    setModalContent(null)
  }, [])

  const modal = useMemo(() => {
    if (modalContent === null) {
      return null
    }
    const { title, content, closeOnClickOutside } = modalContent
    return (
      <Modal onClose={onClose} title={title} closeOnClickOutside={closeOnClickOutside}>
        {content}
      </Modal>
    )
  }, [modalContent, onClose])

  const showModal = useCallback(
    (
      title: ReactNode,

      getContent: (onClose: () => void) => React.JSX.Element,
      closeOnClickOutside = true,
    ) => {
      setModalContent({
        closeOnClickOutside,
        content: getContent(onClose),
        title,
      })
    },
    [onClose],
  )

  return [modal, showModal]
}
