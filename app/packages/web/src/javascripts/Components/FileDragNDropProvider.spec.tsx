/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { ElementIds } from '@/Constants/ElementIDs'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import FileDragNDropProvider, { useFileDragNDrop } from './FileDragNDropProvider'

jest.mock('@/Hooks/usePremiumModal', () => ({ usePremiumModal: () => ({ activate: jest.fn() }) }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function NoteTarget() {
  const { addDragTarget, removeDragTarget } = useFileDragNDrop()
  return (
    <div
      data-note-target
      ref={(element) => {
        if (!element) {
          return
        }
        addDragTarget(element, { getTooltipText: (t) => t('dropFilesLinkNote'), callback: () => undefined })
        return () => removeDragTarget(element)
      }}
    />
  )
}

it('relabels the active file drop and switches to the generic hint outside a target', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  container.id = ElementIds.RootId
  const root = createRoot(container)
  const application = { files: { isFileNameFileBackupRelated: () => false } }

  const enter = (element: Element) => {
    const event = new Event('dragenter', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', {
      value: { items: [{ kind: 'file', getAsFile: () => ({ name: 'upload.txt' }) }] },
    })
    return act(() => {
      element.dispatchEvent(event)
    })
  }

  try {
    await act(() =>
      root.render(
        <FileDragNDropProvider application={application as never}>
          <NoteTarget />
        </FileDragNDropProvider>,
      ),
    )
    await enter(container.querySelector('[data-note-target]')!)
    expect(container.textContent).toContain('Drop files to upload and link them to the current note')
    await act(() => changeLanguage('pt-PT'))
    expect(container.textContent).toContain('Largue os ficheiros para os carregar e associar à nota atual')
    await enter(container)
    expect(container.textContent).toBe('Largue os ficheiros para os carregar')
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
