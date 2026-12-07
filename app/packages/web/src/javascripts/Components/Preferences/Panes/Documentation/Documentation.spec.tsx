/** @jest-environment jsdom */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { SUPPORTED_LOCALE_CODES } from '@/Internationalization/Locales'
import Documentation from './Documentation'
import { DOC_CATEGORIES, DocBlock } from './content'

jest.mock('@/Achievements', () => ({
  achievements: { markEvent: jest.fn(), increment: jest.fn() },
  METRICS: { documentationOpened: 'opened', documentationHoursSpent: 'hours' },
}))

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(async () => {
  initializeI18n()
  await changeLanguage('en-US')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(<Documentation />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

function heading(selector: string) {
  return host.querySelector(selector)?.textContent
}

async function clickButton(container: ParentNode, name: string) {
  const button = Array.from(container.querySelectorAll('button')).find((entry) => entry.textContent === name)
  expect(button).toBeDefined()
  await act(async () => button?.click())
}

function searchInput() {
  const input = host.querySelector('input')
  if (!input) {
    throw new Error('Documentation search input missing')
  }
  return input
}

async function search(value: string) {
  const input = searchInput()
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('keeps the active article and related links when changing languages', async () => {
  await clickButton(host, 'Welcome to Standard Red Notes')
  expect(heading('article > h2')).toBe('Welcome to Standard Red Notes')

  await act(async () => changeLanguage('pt-PT'))
  expect(heading('article > h2')).toBe('Boas-vindas ao Standard Red Notes')
  expect(heading('article h3')).toBe('O que está incluído')
  expect(host.textContent).toContain('Ficheiros anexos com cifragem de ponta a ponta.')

  const article = host.querySelector('article')
  if (!article) {
    throw new Error('Documentation article missing')
  }
  await clickButton(article, 'Criar a sua primeira nota')
  expect(heading('article > h2')).toBe('Criar a sua primeira nota')
})

it('keeps the query and searches translated titles, summaries and body text', async () => {
  await search('divulgar')
  expect(host.textContent).toContain('No matching articles. Try a different search.')

  await act(async () => changeLanguage('pt-PT'))
  expect(searchInput().getAttribute('aria-label')).toBe('Pesquisar na documentação')
  expect(searchInput().value).toBe('divulgar')
  await search('teste as cópias')
  const resultsHeading = 'h2[aria-live="polite"]'
  expect(heading(resultsHeading)).toMatch(/^Resultados da pesquisa por «teste as cópias» \(\d+\)$/)
  expect(host.querySelector(resultsHeading)?.nextElementSibling?.textContent).toContain(
    'Criar uma conta e iniciar sessão',
  )

  await search('falhas na recuperação')
  expect(heading(resultsHeading)).toMatch(/^Resultados da pesquisa por «falhas na recuperação» \(\d+\)$/)
  expect(host.querySelector(resultsHeading)?.nextElementSibling?.textContent).toContain(
    'Porque são importantes as cópias de segurança',
  )
})

it('updates article bodies in place and identifies the English fallback when a translation is missing', async () => {
  await clickButton(host, 'Creating your first note')
  expect(host.querySelector('article [lang="en-US"]')?.textContent).toContain('press Tab')

  await act(async () => changeLanguage('pt-BR'))
  expect(heading('article > h2')).toBe('Como criar sua primeira nota')
  expect(host.querySelector('article')?.textContent).toContain('pressione Tab')
  expect(host.querySelector('article [lang="en-US"]')).toBeNull()

  await clickButton(host, 'Como criar uma conta e entrar')
  expect(host.querySelector('article')?.textContent).toContain('Escolha uma senha longa e exclusiva')

  await clickButton(host, 'Como exportar e importar dados')
  expect(host.querySelector('article [lang="en-US"]')).toBeNull()
  expect(host.querySelector('article')?.textContent).toContain('.md')

  const { default: arabicCatalog } = await import('./translations/ar.json')
  const bodies: Record<string, string[]> = arabicCatalog.bodies
  const pageId = 'backups/export-import'
  const savedTranslation = bodies[pageId]
  delete bodies[pageId]
  try {
    await act(async () => changeLanguage('ar'))
    const fallback = host.querySelector('article [lang="en-US"]')
    expect(fallback?.textContent).toContain('plain .md files')
    expect(fallback?.getAttribute('dir')).toBe('ltr')
  } finally {
    bodies[pageId] = savedTranslation
  }

  await act(async () => changeLanguage('pt-PT'))
  expect(heading('article > h2')).toBe('Exportar e importar dados')
  expect(host.querySelector('article')?.textContent).toContain('ficheiros de texto .md')
  expect(host.querySelector('article [lang="en-US"]')).toBeNull()
})

it('preserves displayed Mermaid source when switching between translated guides', async () => {
  await clickButton(host, 'Diagrams with Mermaid')
  const original = host.querySelector('article pre')?.textContent
  expect(original).toContain('App->>Server: Upload ciphertext')

  for (const [locale, title] of [
    ['pt-PT', 'Diagramas com Mermaid'],
    ['pt-BR', 'Diagramas com Mermaid'],
    ['es', 'Diagramas con Mermaid'],
    ['fr', 'Diagrammes avec Mermaid'],
    ['de', 'Diagramme mit Mermaid'],
    ['it', 'Diagrammi con Mermaid'],
    ['nl', 'Diagrammen met Mermaid'],
    ['pl', 'Diagramy w Mermaid'],
    ['ru', 'Диаграммы Mermaid'],
    ['uk', 'Діаграми Mermaid'],
    ['tr', 'Mermaid ile diyagramlar'],
    ['ar', 'المخططات باستخدام Mermaid'],
    ['zh-CN', '使用 Mermaid 绘制图表'],
    ['ja', 'Mermaid で図を作成する'],
    ['ko', 'Mermaid로 다이어그램 만들기'],
  ]) {
    await act(async () => changeLanguage(locale))
    expect(heading('article > h2')).toBe(title)
    expect(host.querySelector('article [lang="en-US"]')).toBeNull()
    expect(host.querySelector('article pre')?.textContent).toBe(original)
  }
})

it.each([
  ['de', 'Willkommen bei Standard Red Notes', 'Ende-zu-Ende-Verschlüsselung'],
  ['es', 'Te damos la bienvenida a Standard Red Notes', 'cifrado de extremo a extremo'],
  ['fr', 'Bienvenue dans Standard Red Notes', 'chiffrement de bout en bout'],
  ['it', 'Ti diamo il benvenuto in Standard Red Notes', 'crittografia end-to-end'],
  ['nl', 'Welkom bij Standard Red Notes', 'end-to-endversleuteling'],
  ['pl', 'Witaj w Standard Red Notes', 'szyfrowaniem end-to-end'],
  ['ru', 'Добро пожаловать в Standard Red Notes', 'сквозным шифрованием'],
  ['uk', 'Вітаємо в Standard Red Notes', 'наскрізним шифруванням'],
  ['tr', 'Standard Red Notes’a hoş geldiniz', 'uçtan uca şifrelemeye'],
  ['ar', 'مرحبًا بك في Standard Red Notes', 'التشفير من طرف إلى طرف'],
  ['zh-CN', '欢迎使用 Standard Red Notes', '端到端加密'],
  ['ja', 'Standard Red Notes へようこそ', 'エンドツーエンド暗号化'],
  ['ko', 'Standard Red Notes에 오신 것을 환영합니다', '종단 간 암호화'],
])('updates the open Getting Started guide in %s', async (locale, title, passage) => {
  await clickButton(host, 'Welcome to Standard Red Notes')
  await act(async () => changeLanguage(locale))
  expect(heading('article > h2')).toBe(title)
  expect(host.querySelector('article > div > p')?.textContent).toContain(passage)
  expect(host.querySelector('article [lang="en-US"]')).toBeNull()
})

it.each([
  ['ar', 'الوثائق', 'البدء', 'rtl'],
  ['ko', '문서', '시작하기', 'ltr'],
])('uses the localized title, navigation and direction for %s', async (locale, title, firstCategory, direction) => {
  await act(async () => changeLanguage(locale))
  expect(heading('h2')).toBe(title)
  expect(host.textContent).toContain(firstCategory)
  expect(document.documentElement.dir).toBe(direction)
})

it('uses UK wording for en-GB and keeps the bundled source for en-US', async () => {
  await clickButton(host, 'Pinning, starring, archiving & trash')
  expect(host.querySelector('article')?.textContent).toContain('empty the Trash')

  await act(async () => changeLanguage('en-GB'))
  expect(heading('article > h2')).toBe('Pinning, starring, archiving & the Bin')
  expect(host.querySelector('article')?.textContent).toContain('empty the Bin')
  expect(host.querySelector('article')?.textContent).not.toContain('Trash')
  expect(host.querySelector('article [lang="en-US"]')).toBeNull()

  await act(async () => changeLanguage('en-US'))
  expect(heading('article > h2')).toBe('Pinning, starring, archiving & trash')
  expect(host.querySelector('article')?.textContent).toContain('empty the Trash')
})

const localizedCodes = SUPPORTED_LOCALE_CODES.filter((language) => language !== 'en-US')
const metadataIds = DOC_CATEGORIES.flatMap((category) => [category.id, ...category.pages.map((page) => page.id)])
const pages = DOC_CATEGORIES.flatMap((category) => category.pages)

function translatableStrings(block: DocBlock): number {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'callout':
      return 1
    case 'list':
    case 'steps':
      return block.items.length
    case 'table':
      return block.rows.length * 2
    case 'code':
      return 0
  }
}

it.each(localizedCodes)('keeps the translated %s navigation and articles aligned with the source', async (code) => {
  const { default: catalog } = await import(`./translations/${code}.json`)
  expect(Object.keys(catalog.metadata).sort()).toEqual([...metadataIds].sort())
  for (const row of Object.values(catalog.metadata) as string[][]) {
    expect(row).toHaveLength(2)
    expect(row.every((value) => value.trim().length > 0)).toBe(true)
  }
  const bodies: Record<string, string[]> = catalog.bodies ?? {}
  expect(Object.keys(bodies).sort()).toEqual(pages.map((page) => page.id).sort())
  for (const page of pages) {
    const strings = bodies[page.id]
    expect(strings).toHaveLength(page.blocks.reduce((count, block) => count + translatableStrings(block), 0))
    expect(strings.every((value) => value.trim().length > 0)).toBe(true)
  }
})
