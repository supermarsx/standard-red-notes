/** @jest-environment jsdom */
import { createHeadlessEditor } from '@lexical/headless'
import { $getRoot } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createMermaidNode, $isMermaidNode, MermaidNode } from '../../Nodes/MermaidNode'
import { InlineFileNode } from '../../../Plugins/InlineFilePlugin/InlineFileNode'
import { prepareDiagramExports } from './diagramExport'

const create = () =>
  createHeadlessEditor({
    nodes: [MermaidNode, InlineFileNode],
    onError: (error) => {
      throw error
    },
  })
it('exports actual diagram images, reuses repeated renders within the job, and preserves the live source', async () => {
  const live = create(),
    target = create()
  live.update(
    () => {
      $getRoot().append(
        $createMermaidNode('graph TD\nA-->B'),
        $createMermaidNode('graph TD\nA-->B'),
        $createMermaidNode('graph LR\nX-->Y', 'dark'),
      )
    },
    { discrete: true },
  )
  target.setEditorState(target.parseEditorState(live.getEditorState().toJSON()))
  initializeI18n()
  await changeLanguage('fr')
  const render = jest
    .fn()
    .mockResolvedValue({ svg: '<svg/>' })
    .mockImplementationOnce(async () => {
      await changeLanguage('pt-PT')
      return { svg: '<svg/>' }
    })
  const rasterize = jest.fn().mockResolvedValue('data:image/png;base64,iVBORw0KGgo=')
  try {
    await changeLanguage('ar')
    await prepareDiagramExports(target, render, rasterize, undefined, 'fr')
    expect(render).toHaveBeenCalledTimes(2)
    expect(render.mock.calls[1][0]).toMatchObject({ theme: { theme: 'dark' }, forExport: true })
    expect(rasterize).toHaveBeenCalledWith('<svg/>', '#1f1f1f')
    target.getEditorState().read(() => {
      for (const node of $getRoot().getChildren()) {
        expect(node).toBeInstanceOf(InlineFileNode)
        const element = (node as InlineFileNode).exportDOM().element as HTMLElement
        expect(element.tagName).toBe('IMG')
        expect(element.getAttribute('data-file-name')).toBe('Diagramme')
      }
    })
    live.getEditorState().read(() => expect($getRoot().getChildren().every($isMermaidNode)).toBe(true))
  } finally {
    await changeLanguage('en-US')
  }
})
it('rejects a stalled render explicitly instead of exporting forever', async () => {
  jest.useFakeTimers()
  const editor = create()
  editor.update(
    () => {
      $getRoot().append($createMermaidNode('graph TD\nA-->B'))
    },
    { discrete: true },
  )
  try {
    const result = prepareDiagramExports(editor, () => new Promise(() => {}))
    const assertion = expect(result).rejects.toThrow('Diagram export took too long')
    await jest.advanceTimersByTimeAsync(20_000)
    await assertion
    editor.getEditorState().read(() => expect($isMermaidNode($getRoot().getFirstChild())).toBe(true))
  } finally {
    jest.useRealTimers()
  }
})
