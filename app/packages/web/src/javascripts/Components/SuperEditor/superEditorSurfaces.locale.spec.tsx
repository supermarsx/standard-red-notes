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
import { $getRoot, createEditor } from 'lexical'
import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { BULLET_STYLES, NUMBER_STYLES, listStylePresetLabel } from './Plugins/ToolbarPlugin/listStyle'
import { LINE_DEDUPE_MODES, LINE_SORT_MODES } from './Plugins/ToolbarPlugin/LineOperations'
import ExcalidrawComponent from './Lexical/Nodes/ExcalidrawComponent'
import SymbolPickerDialog from './Plugins/SymbolPicker/SymbolPickerDialog'
import { $createPageBreakNode, PageBreakNode } from './Lexical/Nodes/PageBreakNode'
import { ManagePageBreaks } from './Layout/ManagePageBreaks'

jest.mock('@excalidraw/excalidraw', () => ({
  defaultLang: { code: 'en' },
  languages: [{ code: 'en' }, { code: 'pt-BR' }, { code: 'pt-PT' }, { code: 'nl-NL' }, { code: 'ar-SA', rtl: true }],
  Excalidraw: ({ langCode }: { langCode: string }) =>
    jest.requireActual<typeof import('react')>('react').createElement('div', { 'data-drawing-language': langCode }),
}))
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
const sortLabels = () => LINE_SORT_MODES.map((mode) => editorText(`lineOperation_${mode}`))

it('localizes the number in page break labels and remove actions while the list is open', async () => {
  const editor = createEditor({ nodes: [PageBreakNode] })
  editor.update(() => $getRoot().append($createPageBreakNode()), { discrete: true })
  await act(() => root.render(createElement(ManagePageBreaks, { editor })))

  const label = container.querySelector('label')
  const remove = container.querySelector('button')
  expect(label?.firstChild?.textContent).toBe('Break 1')
  expect(remove?.getAttribute('aria-label')).toBe('Remove break 1')

  const NumberFormat = Intl.NumberFormat
  const formatter = jest
    .spyOn(Intl, 'NumberFormat')
    .mockImplementation((locale, options) => new NumberFormat(locale === 'ar' ? 'ar-EG' : locale, options))
  try {
    await act(() => changeLanguage('ar'))
    expect(label?.firstChild?.textContent).toBe('الفاصل ١')
    expect(remove?.getAttribute('aria-label')).toBe('إزالة الفاصل ١')
    expect(container.querySelector('button')).toBe(remove)
  } finally {
    formatter.mockRestore()
  }
})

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

it('translates the line sort and de-duplicate menu, including digit placement', async () => {
  expect(sortLabels()).toContain('Reverse line order')
  expect(sortLabels().slice(0, 4)).toEqual([
    'Ascending, 0–9 first',
    'Descending, 0–9 last',
    'Ascending, 0–9 last',
    'Descending, 0–9 first',
  ])
  expect(LINE_DEDUPE_MODES.map(({ labelKey }) => editorText(labelKey))).toEqual([
    'Remove duplicate lines',
    'Remove duplicates (ignore case)',
  ])

  await changeLanguage('pt-PT')
  expect(sortLabels()).toEqual(expect.arrayContaining(['Crescente, 0–9 no início', 'Inverter a ordem das linhas']))
  expect(sortLabels()).not.toContain('Reverse line order')

  await changeLanguage('ja')
  expect(sortLabels().slice(0, 4)).toEqual([
    '昇順（0–9 が先）',
    '降順（0–9 が後）',
    '昇順（0–9 が後）',
    '降順（0–9 が先）',
  ])
  expect(editorText('lineOperation_dedupe')).toBe('重複行を削除')
})

it('updates the drawing block header and toolbar language together', async () => {
  const render = () =>
    act(() => {
      root.render(
        createElement(ExcalidrawComponent, { data: { elements: [], appState: {}, files: {} }, nodeKey: 'drawing' }),
      )
    })
  render()
  const button = () => container.querySelector('button') as HTMLButtonElement
  const drawing = container.querySelector('[data-drawing-language]')
  expect(container.textContent).toContain('Drawing')
  expect(button().textContent).toBe('Expand')
  expect(button().getAttribute('aria-expanded')).toBe('false')
  expect(drawing?.getAttribute('data-drawing-language')).toBe('en')

  await act(() => changeLanguage('pt-PT'))
  expect(container.textContent).toContain('Desenho')
  expect(button().textContent).toBe('Expandir')
  expect(drawing?.getAttribute('data-drawing-language')).toBe('pt-PT')
  expect(document.documentElement.lang).toBe('pt-PT')
  act(() => button().click())
  expect(button().textContent).toBe('Reduzir')
  expect(button().getAttribute('aria-expanded')).toBe('true')

  await act(() => changeLanguage('ar'))
  expect(button().textContent).toBe('تصغير')
  expect(drawing?.getAttribute('data-drawing-language')).toBe('ar-SA')
  expect(drawing?.parentElement?.dir).toBe('rtl')
  expect(document.documentElement.lang).toBe('ar')

  await act(() => changeLanguage('nl'))
  expect(drawing?.getAttribute('data-drawing-language')).toBe('nl-NL')
  expect(drawing?.parentElement?.dir).toBe('ltr')
  expect(button().getAttribute('aria-expanded')).toBe('true')
})

it('localizes symbol picker categories, currency buttons, and currency searches in the open picker', async () => {
  act(() => {
    root.render(createElement(SymbolPickerDialog, { onClose: () => undefined }))
  })
  const captions = () =>
    [...container.querySelectorAll('[data-testid^="symbol-category-"]')].map((el) => el.firstChild?.textContent)
  expect(captions()).toEqual(['Common', 'Arrows', 'Math', 'Greek', 'Currency', 'Punctuation', 'Shapes', 'Latin'])
  const rupee = container.querySelector('[data-symbol="₹"]')!
  const englishName = rupee.getAttribute('aria-label')
  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!

  await act(() => changeLanguage('en-GB'))
  expect(captions()).toContain('Maths')

  await act(() => changeLanguage('pt-PT'))
  expect(captions()).toEqual(['Comuns', 'Setas', 'Matemática', 'Grego', 'Moedas', 'Pontuação', 'Formas', 'Latim'])
  expect(container.querySelector<HTMLInputElement>('input[type="search"]')).toBe(search)
  expect(container.querySelector('[data-symbol="₹"]')).toBe(rupee)
  const portugueseName = new Intl.DisplayNames('pt-PT', { type: 'currency' }).of('INR')!
  expect(portugueseName).not.toBe(englishName)
  expect(rupee.getAttribute('aria-label')).toBe(portugueseName)
  expect(rupee.getAttribute('title')).toBe(portugueseName)
  expect(container.querySelector('[data-symbol="¥"]')?.getAttribute('title')).toBe('Sinal de iene ou yuan')
  expect(container.querySelector('[data-symbol="¤"]')?.getAttribute('title')).toBe('Sinal de moeda')
  // Category names stay stable ids for tests and filtering.
  expect(container.querySelector('[data-testid="symbol-category-Math"]')).not.toBeNull()
  act(() => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setValue.call(search, portugueseName.toLocaleUpperCase('pt-PT'))
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect([...container.querySelectorAll('[data-symbol]')].map((button) => button.getAttribute('data-symbol'))).toEqual([
    '₹',
  ])
  await act(() => changeLanguage('en-US'))
  expect(search.value).toBe(portugueseName.toLocaleUpperCase('pt-PT'))
  expect(container.querySelector('[data-symbol="₹"]')).toBeNull()
  await act(() => changeLanguage('pt-PT'))
  expect(container.querySelector('[data-symbol="₹"]')?.getAttribute('title')).toBe(portugueseName)
})

it('updates arrow labels and matches local names and English aliases in the open picker', async () => {
  act(() => {
    root.render(createElement(SymbolPickerDialog, { onClose: () => undefined }))
  })
  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
  const leftHook = container.querySelector('[data-symbol="↩"]')!
  expect(leftHook.getAttribute('aria-label')).toBe('Leftwards hook arrow')

  await act(() => changeLanguage('fr'))
  expect(container.querySelector('[data-symbol="↩"]')).toBe(leftHook)
  expect(leftHook.getAttribute('aria-label')).toBe('Flèche à crochet vers la gauche')
  expect(leftHook.getAttribute('title')).toBe('Flèche à crochet vers la gauche')
  const setQuery = (text: string) =>
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setValue.call(search, text)
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const results = () => [...container.querySelectorAll('[data-symbol]')].map((el) => el.getAttribute('data-symbol'))
  setQuery('crochet')
  expect(results()).toEqual(['↩', '↪'])
  setQuery('implies')
  expect(results()).toEqual(['⇐', '⇒'])

  await act(() => changeLanguage('ar'))
  expect(document.documentElement.dir).toBe('rtl')
  expect(search.value).toBe('implies')
  expect(results()).toEqual(['⇐', '⇒'])
  expect(container.querySelector('[data-symbol="⇐"]')?.getAttribute('title')).toBe('سهم مزدوج إلى اليسار')
})

it('uses the same translated name for a symbol shared by Common and Punctuation', async () => {
  act(() => {
    root.render(createElement(SymbolPickerDialog, { onClose: () => undefined }))
  })

  const ellipses = [...container.querySelectorAll('[data-symbol="…"]')]
  expect(ellipses).toHaveLength(2)
  expect(ellipses.map((symbol) => symbol.getAttribute('aria-label'))).toEqual(['Ellipsis', 'Ellipsis'])

  await act(() => changeLanguage('fr'))
  expect(ellipses.map((symbol) => symbol.getAttribute('aria-label'))).toEqual([
    'Points de suspension',
    'Points de suspension',
  ])
  expect(container.querySelector('[data-symbol="©"]')?.getAttribute('title')).toBe('Droit d’auteur')
  expect(container.querySelector('[data-symbol="⁂"]')?.getAttribute('title')).toBe('Astérisme')

  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
  act(() => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setValue.call(search, 'tiret cadratin')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect([...container.querySelectorAll('[data-symbol]')].map((symbol) => symbol.getAttribute('data-symbol'))).toEqual([
    '—',
    '—',
  ])
})

it('translates shape and accented-letter labels and searches by either translated name', async () => {
  act(() => {
    root.render(createElement(SymbolPickerDialog, { onClose: () => undefined }))
  })

  const scissors = container.querySelector('[data-symbol="✂"]')!
  const oUmlaut = container.querySelector('[data-symbol="ö"]')!
  expect(scissors.getAttribute('title')).toBe('Scissors')
  expect(oUmlaut.getAttribute('aria-label')).toBe('o umlaut')

  await act(() => changeLanguage('nl'))
  expect(scissors.getAttribute('title')).toBe('Schaar')
  expect(oUmlaut.getAttribute('aria-label')).toBe('o met trema')
  expect(container.querySelector('[data-symbol="☒"]')?.getAttribute('title')).toBe('Vakje met kruis')
  expect(container.querySelector('[data-symbol="œ"]')?.getAttribute('title')).toBe('Ligatuur oe')

  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
  const setQuery = (text: string) =>
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setValue.call(search, text)
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const results = () => [...container.querySelectorAll('[data-symbol]')].map((el) => el.getAttribute('data-symbol'))
  setQuery('schaar')
  expect(results()).toEqual(['✂'])
  setQuery('o met trema')
  expect(results()).toEqual(['ö'])
})

it('keeps distinct translated labels for the math constant pi and the lowercase Greek letter', async () => {
  act(() => {
    root.render(createElement(SymbolPickerDialog, { onClose: () => undefined }))
  })

  const mathPi = container.querySelector('[data-testid="symbol-category-Math"] [data-symbol="π"]')
  const greekPi = container.querySelector('[data-testid="symbol-category-Greek"] [data-symbol="π"]')
  expect(mathPi?.getAttribute('title')).toBe('Pi')
  expect(greekPi?.getAttribute('title')).toBe('Pi (lowercase)')

  await act(() => changeLanguage('pt-PT'))
  expect(mathPi?.getAttribute('aria-label')).toBe('Pi')
  expect(greekPi?.getAttribute('aria-label')).toBe('Pi (minúscula)')
  expect(container.querySelector('[data-symbol="Π"]')?.getAttribute('title')).toBe('Pi (maiúscula)')

  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
  const setQuery = (text: string) =>
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setValue.call(search, text)
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
  setQuery('Pi (minúscula)')
  expect(container.querySelector('[data-testid="symbol-category-Math"]')).toBeNull()
  expect(container.querySelector('[data-testid="symbol-category-Greek"] [data-symbol="π"]')).toBe(greekPi)

  setQuery('conjunto vazio')
  expect([...container.querySelectorAll('[data-symbol]')].map((symbol) => symbol.getAttribute('data-symbol'))).toEqual([
    '∅',
  ])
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
