/** @jest-environment jsdom */

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $getRoot } from 'lexical'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { $createSqlQueryNode, SqlQueryNode } from './SqlQueryNode'

const executeSql = jest.fn()

jest.mock('sql.js', () => ({
  __esModule: true,
  default: async () => ({
    Database: class {
      exec(sql: string) {
        return executeSql(sql)
      }

      close() {}
    },
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('relocalizes SQL controls, results, and diagnostics in place', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const query = 'SELECT name, payload, comment FROM people'

  try {
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'sql-query-locale',
            nodes: [SqlQueryNode],
            editorState: () => $getRoot().append($createSqlQueryNode({ version: 1, setup: '', query })),
            onError: (error) => {
              throw error
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable />}
            placeholder={null}
            ErrorBoundary={LexicalErrorBoundary}
          />
        </LexicalComposer>,
      )
    })
    const block = container.querySelector('[data-sql-query-block]')!
    const run = block.querySelector('button')!
    expect(run.textContent).toBe('Run query')
    executeSql.mockReturnValueOnce([
      {
        columns: ['name', 'payload', 'comment'],
        values: [
          ['Ada', new Uint8Array([7]), null],
          ['Grace', new Uint8Array(1234), '[blob 1 byte]'],
        ],
      },
    ])
    await act(async () => run.click())
    expect(block.textContent).toContain('Rows returned: 2')
    const table = block.querySelector('table')
    const cells = () => [...block.querySelectorAll('td')].map((cell) => cell.textContent)
    expect(cells()).toEqual(['Ada', '[blob 1 byte]', 'NULL', 'Grace', '[blob 1,234 bytes]', '[blob 1 byte]'])

    await act(() => changeLanguage('pt-PT'))
    expect(run.textContent).toBe('Executar consulta')
    expect(block.textContent).toContain('Linhas devolvidas: 2')
    expect(block.querySelector('table')).toBe(table)
    const byteFormat = new Intl.NumberFormat('pt-PT', { style: 'unit', unit: 'byte', unitDisplay: 'long' })
    expect(cells()).toEqual([
      'Ada',
      `[dados binários: ${byteFormat.format(1)}]`,
      'NULL',
      'Grace',
      `[dados binários: ${byteFormat.format(1234)}]`,
      '[blob 1 byte]',
    ])
    expect(block.querySelectorAll('textarea')[1].value).toBe(query)
    expect(executeSql).toHaveBeenCalledTimes(1)

    executeSql.mockImplementationOnce(() => {
      throw new Error('no such table: people')
    })
    await act(async () => run.click())
    const alert = block.querySelector('[role="alert"]')
    expect(alert?.textContent).toBe(
      'Não foi possível executar a consulta SQL. Verifique a preparação e a consulta e tente novamente.',
    )
    const details = block.querySelector('details')
    expect(details?.open).toBe(false)
    expect(details?.querySelector('pre')?.textContent).toBe('no such table: people')
    await act(() => changeLanguage('ru'))
    expect(run.textContent).toBe('Выполнить запрос')
    expect(alert?.textContent).toBe(
      'Не удалось выполнить SQL-запрос. Проверьте код подготовки данных и запрос, затем повторите попытку.',
    )
    expect(details?.querySelector('pre')?.textContent).toBe('no such table: people')
    expect(executeSql).toHaveBeenCalledTimes(2)
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
  }
})
