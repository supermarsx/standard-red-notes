/**
 * @jest-environment jsdom
 *
 * Locale contract for the Super editor surfaces that used to print English in
 * every language: list marker presets, the line sort / de-duplicate menu, the
 * drawing block header, the symbol picker's category captions and the
 * multi-cursor replace prompt.
 */
import { act, createElement } from 'react'
import { createRoot, Root } from 'react-dom/client'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { BULLET_STYLES, NUMBER_STYLES, listStylePresetLabel } from './Plugins/ToolbarPlugin/listStyle'
import { LINE_DEDUPE_MODES, LINE_SORT_MODES } from './Plugins/ToolbarPlugin/LineOperations'
import ExcalidrawComponent from './Lexical/Nodes/ExcalidrawComponent'
import SymbolPickerDialog from './Plugins/SymbolPicker/SymbolPickerDialog'

jest.mock('@excalidraw/excalidraw', () => ({ Excalidraw: () => null }))
jest.mock('@lexical/react/LexicalComposerContext', () => ({
  useLexicalComposerContext: () => [{ update: jest.fn() }],
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root

beforeAll(() => {
  initializeI18n()
})

beforeEach(async () => {
  await changeLanguage('en-US')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const editorText = (key: string) => i18n.t(`editor:${key}`)
const presetLabel = (value: string) => {
  const preset = [...BULLET_STYLES, ...NUMBER_STYLES].find((candidate) => candidate.value === value)
  if (!preset) {
    throw new Error(`no preset ${value}`)
  }
  return listStylePresetLabel(preset, editorText)
}
const sortLabels = () => LINE_SORT_MODES.map(({ label, labelKey }) => (labelKey ? editorText(labelKey) : label))

it('translates word marker presets and keeps numeral patterns as written', async () => {
  expect([presetLabel('disc'), presetLabel('legal'), presetLabel('decimal')]).toEqual([
    'Disc',
    '1.1.1 (legal)',
    '1, 2, 3',
  ])
  expect(presetLabel('tickbox')).toBe('Checkbox')

  await changeLanguage('en-GB')
  expect(presetLabel('tickbox')).toBe('Tickbox')

  await changeLanguage('pt-PT')
  expect([presetLabel('disc'), presetLabel('tickbox'), presetLabel('legal'), presetLabel('decimal')]).toEqual([
    'Disco',
    'Caixa de verificação',
    '1.1.1 (jurídica)',
    '1, 2, 3',
  ])

  await changeLanguage('de')
  expect(presetLabel('arrow-alt')).toBe('Alternativer Pfeil')
})

it('translates the line sort and de-duplicate menu but not the collation patterns', async () => {
  expect(sortLabels()).toContain('Reverse line order')
  expect(LINE_DEDUPE_MODES.map(({ labelKey }) => editorText(labelKey))).toEqual([
    'Remove duplicate lines',
    'Remove duplicates (ignore case)',
  ])

  await changeLanguage('pt-PT')
  expect(sortLabels()).toEqual(expect.arrayContaining(['0–9 → A–Z', 'Inverter a ordem das linhas']))
  expect(sortLabels()).not.toContain('Reverse line order')

  await changeLanguage('ja')
  expect(editorText('lineOperation_dedupe')).toBe('重複行を削除')
})

it('renders the drawing block header in the reader language', async () => {
  const render = () =>
    act(() => {
      root.render(
        createElement(ExcalidrawComponent, { data: { elements: [], appState: {}, files: {} }, nodeKey: 'drawing' }),
      )
    })
  render()
  const button = () => container.querySelector('button') as HTMLButtonElement
  expect(container.textContent).toContain('Drawing')
  expect(button().textContent).toBe('Expand')
  expect(button().getAttribute('aria-expanded')).toBe('false')

  await act(() => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Desenho')
  expect(button().textContent).toBe('Expandir')
  act(() => button().click())
  expect(button().textContent).toBe('Reduzir')
  expect(button().getAttribute('aria-expanded')).toBe('true')

  await act(() => changeLanguage('ar'))
  expect(button().textContent).toBe('تصغير')
})

it('captions symbol picker categories in the reader language', async () => {
  act(() => {
    root.render(createElement(SymbolPickerDialog, { onClose: () => undefined }))
  })
  const captions = () =>
    [...container.querySelectorAll('[data-testid^="symbol-category-"]')].map((el) => el.firstChild?.textContent)
  expect(captions()).toEqual(['Common', 'Arrows', 'Math', 'Greek', 'Currency', 'Punctuation', 'Shapes', 'Latin'])

  await act(() => changeLanguage('en-GB'))
  expect(captions()).toContain('Maths')

  await act(() => changeLanguage('pt-PT'))
  expect(captions()).toEqual(['Comuns', 'Setas', 'Matemática', 'Grego', 'Moedas', 'Pontuação', 'Formas', 'Latim'])
  // Category names stay stable ids for tests and filtering.
  expect(container.querySelector('[data-testid="symbol-category-Math"]')).not.toBeNull()
})

it('pluralises the multi-cursor replace prompt per locale', async () => {
  const prompt = (count: number) => i18n.t('editor:multiCursorReplaceAllPrompt', { count, term: 'foo' })
  expect([prompt(1), prompt(3)]).toEqual([
    'Replace 1 occurrence of “foo” with:',
    'Replace all 3 occurrences of “foo” with:',
  ])

  await changeLanguage('pt-PT')
  expect(prompt(3)).toBe('Substituir todas as 3 ocorrências de “foo” por:')

  await changeLanguage('ru')
  expect([prompt(1), prompt(3), prompt(5)]).toEqual([
    'Заменить 1 вхождение «foo» на:',
    'Заменить все 3 вхождения «foo» на:',
    'Заменить все 5 вхождений «foo» на:',
  ])
})
