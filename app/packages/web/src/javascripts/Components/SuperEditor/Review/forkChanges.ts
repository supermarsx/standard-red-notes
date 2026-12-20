import { NoteType, type NoteContent } from '@standardrednotes/snjs'
import { noteTypeForEditorIdentifier } from '@standardrednotes/features'
import { computeLineDiff, getDiffableTextFromContent } from '@/Components/RevisionHistoryModal/RevisionDiff'

type ForkBody = Pick<NoteContent, 'text' | 'noteType' | 'editorIdentifier'>
type LexicalDocument = { root: { type: 'root'; children: object[] } }

export type ForkChange = {
  id: number
  start: number
  remove: string[]
  insert: string[]
  before: string
  after: string
}

export type ForkComparison = {
  changes: ForkChange[]
  rebuild: (selected: ReadonlySet<number>) => string
}

export const MAX_FORK_COMPARISON_LENGTH = 2_000_000
const MAX_COMPARISON_UNITS = 12_000

function readDocument(text: string): LexicalDocument | undefined {
  try {
    const body = JSON.parse(text) as LexicalDocument
    if (
      body?.root?.type === 'root' &&
      Array.isArray(body.root.children) &&
      body.root.children.every(
        (node) => node && typeof node === 'object' && typeof (node as { type?: unknown }).type === 'string',
      )
    ) {
      return body
    }
  } catch {
    return undefined
  }
  return undefined
}

function supportsTextEdits(type: NoteType | undefined): boolean {
  return type === undefined || type === NoteType.Plain || type === NoteType.Markdown || type === NoteType.Code
}

function splitText(text: string): string[] {
  return text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []
}

function describeBlocks(lines: string[]): string {
  return lines
    .map((line) => {
      const block = JSON.parse(line) as { type: string }
      const text = getDiffableTextFromContent({
        noteType: NoteType.Super,
        title: '',
        references: [],
        text: JSON.stringify({ root: { children: [block] } }),
      }).trim()
      return text || `[${block.type}]`
    })
    .join('\n')
}

/**
 * Use the revision diff's line matching over indivisible units. In Super, each
 * unit is a complete serialized block, so accepting edits keeps rich content
 * and preserves the source root's independent review and document metadata.
 */
export function compareForkBodies(source: ForkBody, fork: ForkBody): ForkComparison | undefined {
  if (
    source.noteType !== fork.noteType ||
    source.editorIdentifier !== fork.editorIdentifier ||
    source.text.length + fork.text.length > MAX_FORK_COMPARISON_LENGTH
  ) {
    return undefined
  }

  const type =
    source.noteType ?? (source.editorIdentifier ? noteTypeForEditorIdentifier(source.editorIdentifier) : undefined)
  const rich = type === NoteType.Super
  const sourceDocument = rich ? readDocument(source.text) : undefined
  const forkDocument = rich ? readDocument(fork.text) : undefined
  if (rich ? !sourceDocument || !forkDocument : !supportsTextEdits(type)) {
    return undefined
  }

  const original = sourceDocument
    ? sourceDocument.root.children.map((block) => JSON.stringify(block))
    : splitText(source.text)
  const incoming = forkDocument
    ? forkDocument.root.children.map((block) => JSON.stringify(block))
    : splitText(fork.text)
  if (original.length + incoming.length > MAX_COMPARISON_UNITS) {
    return undefined
  }
  const encode = (units: string[]) => units.map((unit) => JSON.stringify(unit)).join('\n')
  const lines = computeLineDiff(encode(original), encode(incoming))
  const changes: ForkChange[] = []
  let start = 0
  let remove: string[] = []
  let insert: string[] = []
  const flush = () => {
    if (!remove.length && !insert.length) {
      return
    }
    const describe = rich ? describeBlocks : (units: string[]) => units.join('')
    const append = (start: number, remove: string[], insert: string[]) => {
      changes.push({ id: changes.length, start, remove, insert, before: describe(remove), after: describe(insert) })
    }
    if (remove.length === insert.length && remove.length > 1) {
      // Expose adjacent aligned replacements independently so a reader can
      // keep a newer source line beside a change they are taking from the fork.
      remove.forEach((unit, index) => append(start + index, [unit], [insert[index]]))
    } else {
      append(start, remove, insert)
    }
    start += remove.length
    remove = []
    insert = []
  }
  for (const line of lines) {
    if (line.type === 'context') {
      flush()
      start++
    } else if (line.type === 'removed') {
      remove.push(original[line.oldNumber! - 1])
    } else {
      insert.push(incoming[line.newNumber! - 1])
    }
  }
  flush()

  return {
    changes,
    rebuild: (selected) => {
      const units: string[] = []
      let end = 0
      for (const change of changes) {
        if (!selected.has(change.id)) {
          continue
        }
        units.push(...original.slice(end, change.start), ...change.insert)
        end = change.start + change.remove.length
      }
      units.push(...original.slice(end))
      if (!sourceDocument) {
        return units.join('')
      }
      if (!units.length) {
        units.push('{"type":"paragraph","version":1,"children":[],"direction":null,"format":"","indent":0}')
      }
      return JSON.stringify({
        ...sourceDocument,
        root: { ...sourceDocument.root, children: units.map((unit) => JSON.parse(unit)) },
      })
    },
  }
}
