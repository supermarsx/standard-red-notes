import { $getRoot, $getNodeByKey, $getState, $setState, createState, $isElementNode, type LexicalNode } from 'lexical'
import { $isListNode, $isListItemNode, type ListNode } from '@lexical/list'
import { $isHeadingNode } from '@lexical/rich-text'
import { $getChecklistCheckedForUser } from './checklistPersonalTicks'
import english from '@/Internationalization/Resources/en/checklistTotals'
import type { ChecklistTotalLabel } from './useChecklistTotalTranslation'

export type ChecklistTotalConfig = {
  title: string
  scope: 'checklist' | 'section' | 'sections' | 'document'
  sections: string[]
  display: 'breakdown' | 'all' | 'done' | 'open'
  parentheses: boolean
  currency: boolean
  separated: boolean
  decimal: 'auto' | '.' | ','
  includeNested: boolean
  checklistId?: string
}
export const DEFAULT_CHECKLIST_TOTAL: ChecklistTotalConfig = {
  title: '',
  scope: 'checklist',
  sections: [],
  display: 'breakdown',
  parentheses: true,
  currency: true,
  separated: true,
  decimal: 'auto',
  includeNested: true,
}
export function normalizeChecklistTotal(value: Partial<ChecklistTotalConfig> = {}): ChecklistTotalConfig {
  return {
    title: typeof value.title === 'string' ? value.title.slice(0, 120) : '',
    scope: ['checklist', 'section', 'sections', 'document'].includes(value.scope ?? '') ? value.scope! : 'checklist',
    sections: Array.isArray(value.sections)
      ? value.sections
          .filter((s) => typeof s === 'string')
          .slice(0, 100)
          .map((s) => s.slice(0, 240))
      : [],
    display: ['breakdown', 'all', 'done', 'open'].includes(value.display ?? '') ? value.display! : 'breakdown',
    parentheses: value.parentheses !== false,
    currency: value.currency !== false,
    separated: value.separated !== false,
    decimal: value.decimal === '.' || value.decimal === ',' ? value.decimal : 'auto',
    includeNested: value.includeNested !== false,
    ...(typeof value.checklistId === 'string' ? { checklistId: value.checklistId.slice(0, 96) } : {}),
  }
}

const CURRENCY = '(?:GBP|USD|EUR|CAD|AUD|NZD|JPY|CHF|BRL|INR|CNY|[$£€¥₹])'
const NUMBER = '[+-]?\\d(?:[\\d.,\\u00a0 ]{0,31}\\d)?'
const AMOUNT = `(?:[+-]?${CURRENCY}\\s*)?${NUMBER}(?:\\s*${CURRENCY})?`
const aliases: Record<string, string> = { '£': 'GBP', $: 'USD', '€': 'EUR', '¥': 'JPY', '₹': 'INR' }
export type ChecklistAmount = { currency: string; minor: bigint }

function parseAmount(raw: string, decimal: ChecklistTotalConfig['decimal']): ChecklistAmount | undefined {
  const currency = raw.match(new RegExp(CURRENCY, 'i'))?.[0].toUpperCase() ?? ''
  let value = raw.replace(new RegExp(CURRENCY, 'gi'), '').replace(/[\s\u00a0]/g, '')
  const minus = value.startsWith('-')
  value = value.replace(/^[+-]/, '')
  let mark = decimal
  if (mark === 'auto') {
    const lastDot = value.lastIndexOf('.')
    const lastComma = value.lastIndexOf(',')
    const last = Math.max(lastDot, lastComma)
    // A lone three-digit tail is a grouping separator. Explicit settings remove ambiguity.
    mark = last >= 0 && value.length - last - 1 <= 2 ? (lastDot > lastComma ? '.' : ',') : '.'
    if (last >= 0 && value.length - last - 1 === 3 && !(lastDot >= 0 && lastComma >= 0)) {
      value = value.replace(/[.,]/g, '')
    }
  }
  const other = mark === '.' ? ',' : '.'
  const parts = value.split(mark)
  if (parts.length > 2 || (parts[1]?.length ?? 0) > 2 || (parts[1] && !/^\d+$/.test(parts[1]))) {
    return undefined
  }
  const integer = parts[0]
  if (integer.includes(other) && !new RegExp(`^\\d{1,3}(?:\\${other}\\d{3})+$`).test(integer)) {
    return undefined
  }
  const digits = integer.replace(/[.,]/g, '')
  if (!/^\d{1,15}$/.test(digits)) {
    return undefined
  }
  const minor = BigInt(digits) * BigInt(100) + BigInt((parts[1] ?? '').padEnd(2, '0'))
  return { currency: aliases[currency] ?? currency, minor: minus ? -minor : minor }
}

/** Only explicit price-shaped spans count; quantities, dates and task IDs are left alone. */
export function parseChecklistAmounts(text: string, config: ChecklistTotalConfig): ChecklistAmount[] {
  const found: Array<{ start: number; end: number; amount: ChecklistAmount }> = []
  const scan = (pattern: RegExp, extract: (match: RegExpMatchArray) => string) => {
    for (const match of text.matchAll(pattern)) {
      const start = match.index!
      const end = start + match[0].length
      if (found.some((span) => start < span.end && end > span.start)) {
        continue
      }
      const amount = parseAmount(extract(match), config.decimal)
      if (amount) {
        found.push({ start, end, amount })
      }
    }
  }
  // Explicit currency is always recognized first, preventing duplicates inside parentheses.
  if (config.currency) {
    scan(new RegExp(`(?:[+-]?${CURRENCY}\\s*${NUMBER}|${NUMBER}\\s*${CURRENCY})(?![\\w.,])`, 'gi'), (m) => m[0])
  }
  if (config.parentheses) {
    scan(new RegExp(`\\(\\s*(${AMOUNT})\\s*\\)`, 'gi'), (m) => m[1])
  }
  if (config.separated) {
    scan(new RegExp(`(?:\\||::|\\s[—–-]\\s)\\s*(${AMOUNT})\\s*(?=$|[;|])`, 'gi'), (m) => m[1])
  }
  return found.map(({ amount }) => amount)
}

const checklistIdState = createState('srnChecklistTotalId', {
  parse: (value) => (typeof value === 'string' ? value : ''),
})
export function $ensureChecklistTotalId(list: ListNode): string {
  const id = $getState(list, checklistIdState) || crypto.randomUUID()
  $setState(list, checklistIdState, id)
  return id
}

/** A copied list gets its own total scope. Lists never referenced by a total need no identifier. */
export function $renewCopiedChecklistTotalId(list: ListNode): { original: string; replacement: string } | undefined {
  const original = $getState(list, checklistIdState)
  if (!original) {
    return undefined
  }
  const replacement = crypto.randomUUID()
  $setState(list, checklistIdState, replacement)
  return { original, replacement }
}

type Task = {
  node: LexicalNode
  text: string
  done: boolean
  lists: ListNode[]
  sections: string[]
  sectionNames: string[]
}
export type ChecklistTotals = {
  count: number
  currencies: Array<{ currency: string; all: bigint; done: bigint; open: bigint }>
}

function $documentTasks(selfUuid?: string) {
  const tasks: Task[] = []
  const sectionAt = new Map<string, string[]>()
  let sections: Array<{ level: number; title: string; key: string }> = []
  const visit = (node: LexicalNode, lists: ListNode[]) => {
    if ($isHeadingNode(node)) {
      const level = Number(node.getTag().slice(1))
      sections = sections.filter((section) => section.level < level)
      sections.push({ level, title: node.getTextContent().trim(), key: node.getKey() })
    }
    sectionAt.set(
      node.getKey(),
      sections.map((section) => section.key),
    )
    const nextLists = $isListNode(node) ? [...lists, node] : lists
    if ($isListItemNode(node) && lists.at(-1)?.getListType() === 'check') {
      const text = node
        .getChildren()
        .filter((child) => !$isListNode(child) && child.getType() !== 'checklist-total')
        .map((child) => child.getTextContent())
        .join('')
      if (text.trim()) {
        tasks.push({
          node,
          text,
          done: $getChecklistCheckedForUser(node, selfUuid),
          lists,
          sections: sections.map((section) => section.key),
          sectionNames: sections.map((section) => section.title),
        })
      }
    }
    if ($isElementNode(node)) {
      for (const child of node.getChildren()) {
        visit(child, nextLists)
      }
    }
  }
  visit($getRoot(), [])
  return { tasks, sectionAt }
}

export function $calculateChecklistTotals(
  key: string,
  config: ChecklistTotalConfig,
  selfUuid?: string,
): ChecklistTotals {
  const { tasks, sectionAt } = $documentTasks(selfUuid)
  const anchor = $getNodeByKey(key)
  let checklist: ListNode | undefined
  let parent: LexicalNode | null = anchor
  while (parent) {
    if ($isListNode(parent) && parent.getListType() === 'check') {
      checklist = parent
      break
    }
    // A total inserted just after a list still belongs to that list.
    const previous = parent.getPreviousSibling()
    if ($isListNode(previous) && previous.getListType() === 'check') {
      checklist = previous
      break
    }
    parent = parent.getParent()
  }
  if (config.checklistId && (!checklist || $getState(checklist, checklistIdState) !== config.checklistId)) {
    checklist = tasks
      .flatMap((task) => task.lists)
      .find((list) => $getState(list, checklistIdState) === config.checklistId)
  }
  const currentSection = sectionAt.get(key)?.at(-1)
  const selected = new Set(config.sections.map((name) => name.trim().toLocaleLowerCase()))
  const totals = new Map<string, { currency: string; all: bigint; done: bigint; open: bigint }>()
  let count = 0
  for (const task of tasks) {
    if (
      config.scope === 'checklist' &&
      (!checklist || !(config.includeNested ? task.lists.includes(checklist) : task.lists.at(-1) === checklist))
    ) {
      continue
    }
    if (
      config.scope === 'section' &&
      (currentSection ? !task.sections.includes(currentSection) : task.sections.length > 0)
    ) {
      continue
    }
    if (config.scope === 'sections' && !task.sectionNames.some((name) => selected.has(name.toLocaleLowerCase()))) {
      continue
    }
    const amounts = parseChecklistAmounts(task.text, config)
    if (amounts.length) {
      count += 1
    }
    for (const amount of amounts) {
      const total = totals.get(amount.currency) ?? {
        currency: amount.currency,
        all: BigInt(0),
        done: BigInt(0),
        open: BigInt(0),
      }
      total.all += amount.minor
      total[task.done ? 'done' : 'open'] += amount.minor
      totals.set(amount.currency, total)
    }
  }
  return { count, currencies: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)) }
}

export function formatChecklistMoney(minor: bigint, currency: string, locale?: string): string {
  const absolute = minor < BigInt(0) ? -minor : minor
  const integer = minor / BigInt(100)
  const fraction = (absolute % BigInt(100)).toLocaleString(locale, { minimumIntegerDigits: 2, useGrouping: false })
  return new Intl.NumberFormat(locale, {
    ...(currency ? { style: 'currency', currency, currencyDisplay: 'code' } : {}),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .formatToParts(minor < BigInt(0) && integer === BigInt(0) ? -0 : integer)
    .map((part) => (part.type === 'fraction' ? fraction : part.value))
    .join('')
}

export function checklistTotalsText(
  total: ChecklistTotals,
  config: ChecklistTotalConfig,
  label: ChecklistTotalLabel = (key) => english[key],
  locale?: string,
): string {
  const lines = total.currencies.map((sum) => {
    const groups = config.display === 'breakdown' ? (['all', 'done', 'open'] as const) : [config.display]
    const captions = { all: 'checklistTotalAll', done: 'checklistTotalDone', open: 'checklistTotalOpen' } as const
    return groups
      .map((group) => `${label(captions[group])} ${formatChecklistMoney(sum[group], sum.currency, locale)}`)
      .join(' · ')
  })
  return `${config.title || label('checklistTotalDefaultTitle')}: ${lines.join(' / ') || label('checklistTotalEmpty')}`
}

export function parseChecklistTotalKeyword(text: string): ChecklistTotalConfig | undefined {
  const match = /^\{\{total:(checklist|section|sections|document)(?::([^}]+))?\}\}$/i.exec(text)
  if (!match) {
    return undefined
  }
  const parts = (match[2] ?? '').split(':')
  const last = parts.at(-1)
  const display = ['all', 'done', 'open', 'breakdown'].includes(last ?? '') ? parts.pop() : 'breakdown'
  return normalizeChecklistTotal({
    scope: match[1].toLowerCase() as ChecklistTotalConfig['scope'],
    display: display as ChecklistTotalConfig['display'],
    sections: parts
      .join(':')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  })
}
