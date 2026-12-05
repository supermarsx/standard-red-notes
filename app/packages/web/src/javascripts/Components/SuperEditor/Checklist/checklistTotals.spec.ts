/** @jest-environment jsdom */
import { createHeadlessEditor } from '@lexical/headless'
import { $getRoot, $createParagraphNode, $createTextNode, type TextNode, type ElementNode } from 'lexical'
import { $createListItemNode, $createListNode } from '@lexical/list'
import { $createHeadingNode } from '@lexical/rich-text'
import { BlockEditorNodes } from '../Lexical/Nodes/AllNodes'
import { $createChecklistTotalNode } from '../Lexical/Nodes/ChecklistTotalNode'
import {
  $calculateChecklistTotals,
  $ensureChecklistTotalId,
  formatChecklistMoney,
  normalizeChecklistTotal,
  parseChecklistAmounts,
  parseChecklistTotalKeyword,
  checklistTotalsText,
} from './checklistTotals'
import { $setChecklistPerPerson, $setChecklistPersonalTick } from './checklistPersonalTicks'

const config = normalizeChecklistTotal()

describe('checklist total presentation', () => {
  it('formats negative fractions and large exact amounts with the active decimal and grouping symbols', () => {
    expect(formatChecklistMoney(BigInt(-5), '', 'de')).toBe('-0,05')
    expect(formatChecklistMoney(BigInt('900719925474099312'), '', 'de')).toBe('9.007.199.254.740.993,12')
  })

  it('translates an unset title and preserves explicitly saved titles', () => {
    const empty = { currencies: [], count: 0 }
    const label = (key: string) => (key === 'checklistTotalDefaultTitle' ? '合計' : '金額なし')
    expect(checklistTotalsText(empty, config, label, 'ja')).toBe('合計: 金額なし')
    expect(checklistTotalsText(empty, normalizeChecklistTotal({ title: 'Total' }), label, 'ja')).toBe('Total: 金額なし')
  })
})

describe('checklist price recognition', () => {
  it.each([
    ['Milk (2.50)', '', '250'],
    ['Milk (£2.50)', 'GBP', '250'],
    ['Milk £2.50', 'GBP', '250'],
    ['Milk | 2.50', '', '250'],
    ['Milk :: 2,50', '', '250'],
    ['Milk - 2.50', '', '250'],
    ['Milk (EUR 1.234,56)', 'EUR', '123456'],
    ['Milk $1,234.56', 'USD', '123456'],
    ['Refund (-2.50)', '', '-250'],
    ['Refund -£2.50', 'GBP', '-250'],
    ['Budget (1,234)', '', '123400'],
  ])('recognizes %s without floating-point rounding', (text, currency, minor) => {
    expect(parseChecklistAmounts(text, config)).toEqual([{ currency, minor: BigInt(minor) }])
  })
  it('counts each amount once and keeps currencies separate', () => {
    expect(parseChecklistAmounts('Milk (£2.50) + €3.20 + £1.10', config)).toEqual([
      { currency: 'GBP', minor: BigInt(250) },
      { currency: 'EUR', minor: BigInt(320) },
      { currency: 'GBP', minor: BigInt(110) },
    ])
  })
  it('ignores ordinary quantities, dates, versions and parenthetical prose', () => {
    expect(parseChecklistAmounts('Buy 12 eggs on 2026-11-28 (pack of 6), version 1.2.3', config)).toEqual([])
  })
  it('honors format switches and explicit decimal separators', () => {
    expect(
      parseChecklistAmounts('Milk (2.50) £3.00 | 4.50', {
        ...config,
        parentheses: false,
        currency: false,
        separated: false,
      }),
    ).toEqual([])
    expect(parseChecklistAmounts('Milk (1,234)', { ...config, decimal: ',' })).toEqual([])
    expect(parseChecklistAmounts('Milk (12,34)', { ...config, decimal: ',' })).toEqual([
      { currency: '', minor: BigInt(1234) },
    ])
  })
})

describe('live checklist scopes and persistence', () => {
  const editor = () =>
    createHeadlessEditor({
      namespace: 'totals-test',
      nodes: BlockEditorNodes,
      onError: (error) => {
        throw error
      },
    })
  it('computes done and open amounts once across sections and nested checklists, updating after edits', () => {
    const instance = editor()
    instance.update(
      () => {
        const row = $createListItemNode(true).append($createTextNode('Milk (£2.50)'))
        const subtask = $createListItemNode(false).append($createTextNode('Bread (£1.20)'))
        const list = $createListNode('check').append(
          row,
          $createListItemNode().append($createListNode('check').append(subtask)),
        )
        const id = $ensureChecklistTotalId(list)
        const field = $createChecklistTotalNode({ ...config, checklistId: id })
        $getRoot().append(
          $createHeadingNode('h1').append($createTextNode('Food')),
          list,
          $createParagraphNode().append(field),
          $createHeadingNode('h1').append($createTextNode('Travel')),
          $createListNode('check').append($createListItemNode(false).append($createTextNode('Train (£10.00)'))),
        )
        const calculate = (overrides = {}) => $calculateChecklistTotals(field.getKey(), { ...config, ...overrides })
        expect(calculate().currencies).toEqual([
          { currency: 'GBP', all: BigInt(370), done: BigInt(250), open: BigInt(120) },
        ])
        expect(calculate({ includeNested: false }).currencies[0].all).toBe(BigInt(250))
        expect(calculate({ scope: 'document' }).currencies[0].all).toBe(BigInt(1370))
        expect(calculate({ scope: 'section' }).currencies[0].all).toBe(BigInt(370))
        expect(calculate({ scope: 'sections', sections: ['Food', 'Travel', 'Food'] }).currencies[0].all).toBe(
          BigInt(1370),
        )
        subtask.setChecked(true)
        const subtaskText = subtask.getFirstChildOrThrow() as TextNode
        subtaskText.setTextContent('Bread (£1.30)')
        expect(calculate().currencies[0]).toEqual({
          currency: 'GBP',
          all: BigInt(380),
          done: BigInt(380),
          open: BigInt(0),
        })
      },
      { discrete: true },
    )
    const saved = JSON.stringify(instance.getEditorState().toJSON())
    const reopened = editor()
    reopened.setEditorState(reopened.parseEditorState(saved))
    reopened.getEditorState().read(() => {
      const field = ($getRoot().getChildAtIndex(2) as ElementNode).getFirstChildOrThrow()
      expect(field.getType()).toBe('checklist-total')
      const stored = field.exportJSON() as unknown as { config: typeof config }
      expect($calculateChecklistTotals(field.getKey(), stored.config).currencies[0].all).toBe(BigInt(380))
    })
  })
  it('uses personal completion marks and distinguishes repeated heading names', () => {
    const instance = editor()
    instance.update(
      () => {
        const task = $createListItemNode().append($createTextNode('Lunch (5.00)'))
        $setChecklistPerPerson(task, true)
        $setChecklistPersonalTick(task, 'alice', true)
        const field = $createChecklistTotalNode({ ...config, scope: 'section' })
        $getRoot().append(
          $createHeadingNode('h1').append($createTextNode('Food')),
          $createListNode('check').append($createListItemNode().append($createTextNode('Old (99.00)'))),
          $createHeadingNode('h1').append($createTextNode('Food')),
          $createListNode('check').append(task),
          $createParagraphNode().append(field),
        )
        expect(
          $calculateChecklistTotals(field.getKey(), { ...config, scope: 'section' }, 'alice').currencies[0].done,
        ).toBe(BigInt(500))
        expect(
          $calculateChecklistTotals(field.getKey(), { ...config, scope: 'section' }, 'bob').currencies[0].open,
        ).toBe(BigInt(500))
        expect(
          checklistTotalsText(
            $calculateChecklistTotals(field.getKey(), { ...config, scope: 'section' }, 'alice'),
            config,
          ),
        ).toContain('Done 5.00')
      },
      { discrete: true },
    )
  })
  it('accepts scope, named-section and completion keywords', () => {
    expect(parseChecklistTotalKeyword('{{total:document}}')?.scope).toBe('document')
    expect(parseChecklistTotalKeyword('{{total:section:done}}')?.display).toBe('done')
    expect(parseChecklistTotalKeyword('{{total:sections:Food,Travel:open}}')).toMatchObject({
      scope: 'sections',
      sections: ['Food', 'Travel'],
      display: 'open',
    })
    expect(parseChecklistTotalKeyword('{{total:unknown}}')).toBeUndefined()
  })
})
