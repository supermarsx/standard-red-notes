import Icon from '@/Components/Icon/Icon'
import { getPositionedPopoverStyles } from '@/Components/Popover/GetPositionedPopoverStyles'
import { getAdjustedStylesForNonPortalPopover } from '@/Components/Popover/Utils/getAdjustedStylesForNonPortal'
import StyledTooltip from '@/Components/StyledTooltip/StyledTooltip'
import { useElementResize } from '@/Hooks/useElementRect'
import { $isAutoLinkNode, LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import { mergeRegister } from '@lexical/utils'
import { classNames } from '@standardnotes/snjs'
import { addToast, ToastType } from '@standardnotes/toast'
import { COMMAND_PRIORITY_LOW, LexicalEditor, SELECTION_CHANGE_COMMAND } from 'lexical'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { getDOMRangeRect } from '../../Lexical/Utils/getDOMRangeRect'
import { superEditorPortalTarget } from '../../ownSuperEditorElements'
import { createPortal } from 'react-dom'

type Props = {
  linkNode: LinkNode
  editor: LexicalEditor
  isMobile: boolean
  setIsEditingLink: (isEditingLink: boolean) => void
}

const LinkViewer = ({ isMobile, editor, linkNode, setIsEditingLink }: Props) => {
  const { t, i18n } = useTranslation(['editor', 'sharing'])
  const copyLabel = t('sharing:shareLinkCopy')
  const editLabel = t('editLink')
  const removeLabel = t('removeLink')
  const linkViewerRef = useRef<HTMLDivElement>(null)

  const [linkUrl, isAutoLink] = useMemo(() => {
    let linkUrl = ''
    let isAutoLink = false
    editor.getEditorState().read(() => {
      linkUrl = linkNode.getURL()
      isAutoLink = $isAutoLinkNode(linkNode)
    })
    return [linkUrl, isAutoLink]
  }, [editor, linkNode])

  const linkNodeDOM = useMemo(() => {
    return editor.getElementByKey(linkNode.getKey())
  }, [editor, linkNode])

  const rangeRect = useRef<DOMRect | undefined>(undefined)
  const updateLinkEditorPosition = useCallback(() => {
    if (isMobile) {
      return
    }

    const nativeSelection = window.getSelection()
    const rootElement = editor.getRootElement()

    if (nativeSelection !== null && rootElement !== null) {
      if (rootElement.contains(nativeSelection.anchorNode)) {
        rangeRect.current = getDOMRangeRect(nativeSelection, rootElement)
      }
    }

    const linkEditorElement = linkViewerRef.current

    if (!linkEditorElement) {
      setTimeout(updateLinkEditorPosition)
      return
    }

    if (!rootElement) {
      return
    }

    if (!linkNodeDOM) {
      return
    }

    const linkEditorRect = linkEditorElement.getBoundingClientRect()
    const rootElementRect = rootElement.getBoundingClientRect()
    const linkNodeRect = linkNodeDOM.getBoundingClientRect()

    const calculatedStyles = getPositionedPopoverStyles({
      align: 'center',
      side: 'top',
      anchorRect: linkNodeRect,
      popoverRect: linkEditorRect,
      documentRect: rootElementRect,
      offset: 12,
      maxHeightFunction: () => 'none',
    })
    if (calculatedStyles) {
      const adjustedStyles = getAdjustedStylesForNonPortalPopover(linkEditorElement, calculatedStyles)
      Object.entries(adjustedStyles).forEach(([key, value]) => {
        linkEditorElement.style.setProperty(key, value)
      })
      linkEditorElement.style.opacity = '1'
    }
  }, [editor, isMobile, linkNodeDOM])

  useElementResize(linkViewerRef.current, updateLinkEditorPosition)

  useEffect(() => {
    updateLinkEditorPosition()

    return mergeRegister(
      editor.registerUpdateListener(() => {
        updateLinkEditorPosition()
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        (_payload) => {
          updateLinkEditorPosition()
          return false
        },
        COMMAND_PRIORITY_LOW,
      ),
    )
  }, [editor, updateLinkEditorPosition])

  if (!linkUrl) {
    return null
  }

  return createPortal(
    <div
      className={classNames(
        'z-dropdown-menu border-border bg-contrast shadow-contrast absolute rounded-lg border px-2 py-1 shadow-sm',
        isMobile
          ? 'bottom-12 left-1/2 w-[calc(100%_-_1rem)] -translate-x-1/2'
          : 'translucent-ui:border-(--popover-border-color) translucent-ui:bg-(--popover-background-color) translucent-ui:[backdrop-filter:var(--popover-backdrop-filter)] top-0 left-0 w-auto translate-x-0 opacity-0',
      )}
      ref={linkViewerRef}
    >
      <div className="flex items-center gap-1">
        <a
          className={classNames(
            'mr-1 flex flex-grow items-center gap-2 overflow-hidden whitespace-nowrap underline',
            isAutoLink && 'py-2.5',
          )}
          href={linkUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon type="open-in" className="ml-1 flex-shrink-0" />
          <div className="max-w-[35ch] overflow-hidden text-ellipsis">{linkUrl}</div>
        </a>
        <StyledTooltip showOnMobile showOnHover label={copyLabel} localizeLabel={false}>
          <button
            type="button"
            aria-label={copyLabel}
            className="enabled:hover:bg-default enabled:hover:md:translucent-ui:border-(--popover-border-color) flex items-center justify-center rounded p-2 select-none disabled:opacity-50 md:border md:border-transparent"
            onClick={() => {
              navigator.clipboard.writeText(linkUrl).then(
                () => {
                  addToast({ type: ToastType.Success, message: i18n.t('sharing:copiedToClipboard') })
                },
                (error) => {
                  console.error(error)
                  addToast({ type: ToastType.Error, message: i18n.t('sharing:failedToCopyToClipboard') })
                },
              )
            }}
            onMouseDown={(event) => event.preventDefault()}
          >
            <Icon type="copy" size="medium" />
          </button>
        </StyledTooltip>
        {!isAutoLink && (
          <>
            <StyledTooltip showOnMobile showOnHover label={editLabel} localizeLabel={false}>
              <button
                type="button"
                aria-label={editLabel}
                className="enabled:hover:bg-default enabled:hover:md:translucent-ui:border-(--popover-border-color) flex items-center justify-center rounded p-2 select-none disabled:opacity-50 md:border md:border-transparent"
                onClick={() => {
                  setIsEditingLink(true)
                }}
                onMouseDown={(event) => event.preventDefault()}
              >
                <Icon type="pencil-filled" size="medium" />
              </button>
            </StyledTooltip>
            <StyledTooltip showOnMobile showOnHover label={removeLabel} localizeLabel={false}>
              <button
                type="button"
                aria-label={removeLabel}
                className="enabled:hover:bg-default enabled:hover:md:translucent-ui:border-(--popover-border-color) flex items-center justify-center rounded p-2 select-none disabled:opacity-50 md:border md:border-transparent"
                onClick={() => {
                  editor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
                }}
                onMouseDown={(event) => event.preventDefault()}
              >
                <Icon type="trash-filled" size="medium" />
              </button>
            </StyledTooltip>
          </>
        )}
      </div>
    </div>,
    // This viewer belongs to ONE editor, and its own editor's root says which: every open
    // note renders `#super-editor`, so a document-wide lookup could portal this popover
    // into another note's editor — possibly a hidden one, where it renders invisibly.
    superEditorPortalTarget(editor.getRootElement()),
  )
}

export default LinkViewer
