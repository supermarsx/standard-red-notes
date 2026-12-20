import { SNNote } from '@standardrednotes/snjs'
import { FunctionComponent, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '@/Utils/ErrorBoundary'
import MarkdownPreviewPlugin, { MarkdownPreviewResult } from './Plugins/MarkdownPreviewPlugin/MarkdownPreviewPlugin'
import { copyTextToClipboard } from '../../Utils/copyTextToClipboard'
import Modal, { ModalAction } from '@/Components/Modal/Modal'
import { BlocksEditor } from './BlocksEditor'
import { BlocksEditorComposer } from './BlocksEditorComposer'
import { MutuallyExclusiveMediaQueryBreakpoints, useMediaQuery } from '@/Hooks/useMediaQuery'

type Props = {
  note: SNNote
  closeDialog: () => void
}

export const SuperNoteMarkdownPreview: FunctionComponent<Props> = ({ note, closeDialog }) => {
  const { t, i18n } = useTranslation(['editor', 'common', 'sharing'])
  const [preview, setPreview] = useState<MarkdownPreviewResult | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied'>('idle')

  const copy = useCallback(async () => {
    if (preview?.status !== 'ready' || copyState === 'copying') {
      return
    }
    setCopyState('copying')
    const copied = await copyTextToClipboard(
      preview.markdown,
      () => i18n.t('sharing:copiedToClipboard'),
      () => i18n.t('editor:markdownPreviewCopyFailed'),
    )
    setCopyState(copied ? 'copied' : 'idle')
  }, [copyState, i18n, preview])

  useEffect(() => {
    if (copyState === 'copied') {
      const timeout = setTimeout(() => setCopyState('idle'), 1500)
      return () => clearTimeout(timeout)
    }
  }, [copyState])

  const isMobileScreen = useMediaQuery(MutuallyExclusiveMediaQueryBreakpoints.sm)

  const modalActions: ModalAction[] = useMemo(
    () => [
      {
        label: t(copyState === 'copied' ? 'common:copied' : 'common:copy'),
        type: 'primary',
        onClick: copy,
        disabled: preview?.status !== 'ready' || copyState === 'copying',
        mobileSlot: 'left',
      },
      {
        label: t('common:done'),
        type: 'cancel',
        onClick: closeDialog,
        mobileSlot: 'right',
        hidden: !isMobileScreen,
      },
    ],
    [closeDialog, copy, copyState, isMobileScreen, preview?.status, t],
  )

  return (
    <Modal title={t('markdownPreviewTitle')} close={closeDialog} actions={modalActions}>
      <div className="relative w-full px-4 py-4">
        <ErrorBoundary>
          {preview === null && (
            <p role="status" className="text-passive-0 pb-2 text-sm">
              {t('markdownPreviewPreparing')}
            </p>
          )}
          {preview?.status === 'failed' && (
            <p role="alert" className="text-danger pb-2 text-sm">
              {t('markdownPreviewFailed')}
            </p>
          )}
          <BlocksEditorComposer readonly initialValue={note.text}>
            <BlocksEditor
              readonly
              className="relative resize-none text-base focus:shadow-none focus:outline-none"
              spellcheck={note.spellcheck}
            >
              <MarkdownPreviewPlugin onResult={setPreview} />
            </BlocksEditor>
          </BlocksEditorComposer>
        </ErrorBoundary>
      </div>
    </Modal>
  )
}
