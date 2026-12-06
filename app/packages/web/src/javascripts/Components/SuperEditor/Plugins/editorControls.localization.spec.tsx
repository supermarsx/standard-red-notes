import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerTablePlugin, TableCellNode, TableNode, TableRowNode } from '@lexical/table'
import { $createParagraphNode, $getRoot, createEditor } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $getTableWidthSetting } from '../Lexical/Nodes/TableLayoutPolicy'
import ImageCaption from './ImageTools/ImageCaption'
import ImageToolbar from './ImageTools/ImageToolbar'
import { InsertTableDialog } from './TablePlugin'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('@/Components/StyledTooltip/StyledTooltip', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}))

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
})

it('relabels the image toolbar and preserves its focused, unsaved caption', async () => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const save = jest.fn()
  const onPresetSelect = jest.fn()
  try {
    act(() => {
      root.render(
        <>
          <ImageToolbar
            visible
            alignment="left"
            onAlignmentChange={jest.fn()}
            onPresetSelect={onPresetSelect}
            float="none"
            onFloatChange={jest.fn()}
            captionEnabled
            onToggleCaption={jest.fn()}
          />
          <ImageCaption caption="Original" enabled onChange={save} />
        </>,
      )
    })
    const resize = host.querySelector<HTMLButtonElement>('[aria-label="Resize"]')!
    const caption = host.querySelector<HTMLDivElement>('[role="textbox"]')!
    act(() => {
      resize.click()
      caption.focus()
      caption.textContent = 'Unsaved caption text'
    })
    const fullWidth = Array.from(host.querySelectorAll('button')).find(
      ({ textContent }) => textContent === 'Full width',
    )
    expect(fullWidth).toBeDefined()

    await act(async () => {
      await changeLanguage('pt-PT')
    })

    expect(host.querySelector('[aria-label="Redimensionar"]')).toBe(resize)
    expect(host.querySelector('[aria-label="Legenda da imagem"]')).toBe(caption)
    expect(document.activeElement).toBe(caption)
    expect(caption.dataset.placeholder).toBe('Adicionar uma legenda…')
    expect(caption.textContent).toBe('Unsaved caption text')
    expect(save).not.toHaveBeenCalled()
    expect(fullWidth?.textContent).toBe('Largura total')
    act(() => {
      caption.blur()
      fullWidth?.click()
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('Unsaved caption text')
    expect(onPresetSelect).toHaveBeenCalledWith('full')
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})

it('relabels the open table picker and inserts the chosen full-width table with unchanged dimensions', async () => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const editor = createEditor({ nodes: [TableNode, TableRowNode, TableCellNode] })
  const unregister = registerTablePlugin(editor)
  const onClose = jest.fn()
  try {
    editor.update(
      () => {
        const paragraph = $createParagraphNode()
        $getRoot().append(paragraph)
        paragraph.selectEnd()
      },
      { discrete: true },
    )
    act(() => root.render(<InsertTableDialog activeEditor={editor} onClose={onClose} />))
    const grid = host.querySelector('[role="grid"]')!
    const cell = grid.querySelector<HTMLButtonElement>('[aria-label="3 by 2 table"]')!
    act(() => cell.focus())
    expect(host.textContent).toContain('3 × 2 table')

    await act(async () => {
      await changeLanguage('pt-PT')
    })

    expect(host.querySelector('[aria-label="Seletor do tamanho da tabela"]')).toBe(grid)
    expect(grid.querySelector('[aria-label="Tabela de 3 por 2"]')).toBe(cell)
    expect(host.textContent).toContain('Tabela de 3 × 2')
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => cell.click())
    editor.getEditorState().read(() => {
      const table = $getRoot()
        .getChildren()
        .find((node): node is TableNode => node instanceof TableNode)
      expect(table?.getChildrenSize()).toBe(2)
      expect(table?.getColumnCount()).toBe(3)
      expect(table && $getTableWidthSetting(table).method).toBe('full')
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  } finally {
    unregister()
    act(() => root.unmount())
    host.remove()
  }
})
